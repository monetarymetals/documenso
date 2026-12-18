import { DOCUMENSO_INTERNAL_EMAIL } from '@documenso/lib/constants/email';
import { encryptEmailTransportConfig } from '@documenso/lib/server-only/email/email-transport-config';
import { generateDatabaseId, nanoid } from '@documenso/lib/universal/id';
import { prisma } from '@documenso/prisma';
import { seedBlankTemplate } from '@documenso/prisma/seed/templates';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, test } from '@playwright/test';

import { apiSignin } from '../fixtures/authentication';
import { getEnvelopeEditorSettingsTrigger } from '../fixtures/envelope-editor';

test('template notifications show the active default sender and organisation addresses', async ({ page }) => {
  const { user, team, organisation } = await seedUser();
  const claim = organisation.organisationClaim;
  const template = await seedBlankTemplate(user, team.id, {
    createTemplateOptions: {
      title: 'Sender test',
      userId: user.id,
      teamId: team.id,
      internalVersion: 2,
    },
  });

  await prisma.organisationClaim.update({
    where: {
      id: claim.id,
    },
    data: {
      flags: {
        ...claim.flags,
        emailDomains: true,
      },
    },
  });

  const openSender = async () => {
    await getEnvelopeEditorSettingsTrigger(page).click();
    await page.getByRole('button', { name: 'Notifications' }).click();
    return page.locator('label:has-text("Email Sender")').locator('..').getByRole('combobox');
  };

  const transportId = generateDatabaseId('email_transport');
  try {
    await apiSignin({
      page,
      email: user.email,
      redirectPath: `/t/${team.url}/templates/${template.id}/edit`,
    });

    const sender = await openSender();
    await expect(sender).toContainText(DOCUMENSO_INTERNAL_EMAIL.name);
    await expect(sender).toContainText(DOCUMENSO_INTERNAL_EMAIL.address);

    const transport = await prisma.emailTransport.create({
      data: {
        id: transportId,
        type: 'SES',
        name: `Private transport ${nanoid()}`,
        fromName: 'Example Sender',
        fromAddress: 'notifications@example.com',
        config: encryptEmailTransportConfig({ type: 'SES', region: 'us-west-2' }),
        organisationClaims: {
          connect: {
            id: claim.id,
          },
        },
      },
    });

    const domain = `${nanoid().toLowerCase()}.example.com`;
    const address = `contracts@${domain}`;

    await prisma.emailDomain.create({
      data: {
        id: generateDatabaseId('email_domain'),
        domain,
        selector: domain,
        publicKey: '',
        privateKey: '',
        status: 'ACTIVE',
        organisationId: organisation.id,
        emails: {
          create: {
            id: nanoid(),
            organisationId: organisation.id,
            emailName: 'Contracts',
            email: address,
          },
        },
      },
    });

    await page.reload();
    const updated = await openSender();
    await expect(updated).toContainText(transport.fromName);
    await expect(updated).toContainText(transport.fromAddress);
    await updated.click();
    await page.getByRole('option', { name: address }).click();
    await expect(updated).toContainText(address);
  } finally {
    await prisma.organisationClaim.update({
      where: { id: claim.id },
      data: { flags: claim.flags },
    });
    await prisma.emailTransport.deleteMany({
      where: {
        id: transportId,
      },
    });
  }
});
