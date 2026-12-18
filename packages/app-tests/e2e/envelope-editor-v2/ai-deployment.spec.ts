import { DEFAULT_EMBEDDED_EDITOR_CONFIG } from '@documenso/lib/types/envelope-editor';
import { prisma } from '@documenso/prisma';
import { seedBlankDocument } from '@documenso/prisma/seed/documents';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, type Page, test } from '@playwright/test';

import { apiSignin, WEBAPP_ORIGIN_HEADERS } from '../fixtures/authentication';
import { clickEnvelopeEditorStep, openEmbeddedEnvelopeEditor, setRecipientEmail } from '../fixtures/envelope-editor';

const enabled =
  process.env.NEXT_PRIVATE_AI_FEATURES_ENABLED === 'true' &&
  Boolean(process.env.GOOGLE_VERTEX_PROJECT_ID && process.env.GOOGLE_VERTEX_API_KEY);

const checkEditor = async (page: Page) => {
  await expect(page.getByTestId('signer-email-input').first()).toBeVisible();
  await expect(page.locator('button .lucide-sparkles')).toHaveCount(enabled ? 1 : 0);
  await setRecipientEmail(page, 0, 'signer@example.com');
  await clickEnvelopeEditorStep(page, 'addFields');
  await expect(page.getByRole('button', { name: 'Signature', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Detect with AI' })).toHaveCount(enabled ? 1 : 0);
};

test('deployment controls override saved AI preferences and deep links', async ({ page }) => {
  const { user, team, organisation } = await seedUser({
    isPersonalOrganisation: false,
  });
  const document = await seedBlankDocument(user, team.id, {
    internalVersion: 2,
  });

  await prisma.team.update({
    where: {
      id: team.id,
    },
    data: {
      teamGlobalSettings: {
        update: {
          aiFeaturesEnabled: true,
        },
      },
    },
  });

  await apiSignin({
    page,
    email: user.email,
    redirectPath: `/t/${team.url}/documents/${document.id}/edit?step=uploadAndRecipients&ai=true`,
  });

  const prompt = page.getByRole('heading', { name: 'Detect recipients' });

  if (enabled) {
    await expect(prompt).toBeVisible();
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
  } else {
    await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible();
    await expect(prompt).toHaveCount(0);

    for (const endpoint of ['detect-recipients', 'detect-fields']) {
      const response = await page.request.post(`/api/ai/${endpoint}`, {
        headers: WEBAPP_ORIGIN_HEADERS,
        data: {
          teamId: team.id,
          envelopeId: document.id,
        },
      });
      expect(response.status()).toBe(400);
      expect(await response.text()).toContain('AI features are not configured');
    }
  }

  await checkEditor(page);

  for (const path of [`/t/${team.url}`, `/o/${organisation.url}`]) {
    await page.goto(`${path}/settings/document`);
    await expect(page.getByTestId('signature-types-trigger')).toBeVisible();
    await expect(page.locator('label').filter({ hasText: 'AI Features' })).toHaveCount(enabled ? 1 : 0);
  }
});

test('embedded authoring cannot override the AI deployment setting', async ({ page }) => {
  await openEmbeddedEnvelopeEditor(page, {
    envelopeType: 'DOCUMENT',
    mode: 'edit',
    features: {
      ...DEFAULT_EMBEDDED_EDITOR_CONFIG,
      recipients: {
        ...DEFAULT_EMBEDDED_EDITOR_CONFIG.recipients,
        allowAIDetection: true,
      },
      fields: {
        allowAIDetection: true,
      },
    },
  });

  await checkEditor(page);
});
