import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { mapSecondaryIdToTemplateId } from '@documenso/lib/utils/envelope';
import { prisma } from '@documenso/prisma';
import { expect, test } from '@playwright/test';
import { apiSeedDirectTemplate, apiSeedPendingDocument } from '../fixtures/api-seeds';
import { WEBAPP_ORIGIN_HEADERS } from '../fixtures/authentication';
import {
  clickSigningField,
  completeSigning,
  expectFieldsRemaining,
  openSigningPage,
  setupTypedSignature,
} from '../fixtures/envelope-signing';
import { clickKonvaFieldOption, getKonvaElementCountForPage } from '../fixtures/konva';

const size = { page: 1, width: 22, height: 5, positionX: 10 };
const fields = [
  { ...size, type: 'SIGNATURE', positionY: 10 },
  {
    ...size,
    type: 'CHECKBOX',
    positionY: 25,
    fieldMeta: {
      type: 'checkbox',
      values: [{ id: 77, value: 'Additional details', checked: false }],
      direction: 'vertical',
      conditions: { key: 'include' },
    },
  },
  {
    ...size,
    type: 'TEXT',
    positionY: 40,
    fieldMeta: {
      type: 'text',
      required: true,
      conditions: {
        key: 'details',
        show: {
          match: 'all',
          groups: [{ match: 'all', tests: [{ source: 'include', op: 'checked', values: ['77'] }] }],
        },
      },
    },
  },
];
for (const direct of [false, true]) {
  test(`Conditional answers survive switching and are discarded on completion • ${direct ? 'direct template' : 'document'}`, async ({
    page,
    request,
  }) => {
    const signer = { name: 'Rule Tester', email: 'rule-tester@test.documenso.com' };
    const options = { recipients: [signer], fieldsPerRecipient: [fields] };
    const seed = direct
      ? await apiSeedDirectTemplate(request, options)
      : await apiSeedPendingDocument(request, options);
    const url =
      'directLink' in seed ? `/d/${seed.directLink.token}` : `/sign/${seed.distributeResult.recipients[0].token}`;
    const canvas = await openSigningPage(page, url);
    const inserted = await prisma.field.findMany({
      where: { envelopeId: seed.envelope.id },
      orderBy: { positionY: 'asc' },
    });
    const [signature, checkbox, details] = inserted;
    expect(details.fieldMeta?.conditions?.key).toBe('details');
    const count = () => getKonvaElementCountForPage(page, 1, '.field-group');
    const toggle = () => clickKonvaFieldOption(page, 1, checkbox.id, { type: 'checkbox', index: 0 });
    await expect.poll(count).toBe(2);
    if ('distributeResult' in seed) {
      const response = await request.post(`${NEXT_PUBLIC_WEBAPP_URL()}/api/trpc/envelope.field.sign`, {
        headers: WEBAPP_ORIGIN_HEADERS,
        data: {
          json: {
            token: seed.distributeResult.recipients[0].token,
            fieldId: details.id,
            fieldValue: { type: 'TEXT', value: 'Hidden field' },
          },
        },
      });
      expect(response.ok()).toBe(false);
      expect(await response.text()).toContain('This field is hidden');
    }
    await expectFieldsRemaining(page, 1);
    await toggle();
    await expect.poll(count).toBe(3);
    await expectFieldsRemaining(page, 2);
    await clickSigningField(canvas, details);
    await page.locator('#custom-text').fill('Temporary value');
    await page.getByRole('button', { name: 'Enter', exact: true }).click();
    await expectFieldsRemaining(page, 1);
    await toggle();
    await expect.poll(count).toBe(2);
    await toggle();
    await expect.poll(count).toBe(3);
    await clickSigningField(canvas, details);
    await expect(page.locator('#custom-text')).toHaveValue('Temporary value');
    await page.keyboard.press('Escape');
    await toggle();
    await expect.poll(count).toBe(2);
    await setupTypedSignature(page);
    await clickSigningField(canvas, signature);
    await expectFieldsRemaining(page, 0);
    await completeSigning(page, direct ? signer : undefined);
    await page.waitForURL(/\/sign\/.+\/complete/);
    const saved = await prisma.envelope.findFirstOrThrow({
      where: direct
        ? { type: 'DOCUMENT', templateId: mapSecondaryIdToTemplateId(seed.envelope.secondaryId) }
        : { id: seed.envelope.id },
      include: { fields: true },
    });
    expect(saved.fields.find((f) => f.type === 'TEXT')).toMatchObject({ inserted: false, customText: '' });
  });
}
