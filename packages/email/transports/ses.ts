import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { createTransport } from 'nodemailer';

export const createSesTransport = (region: string, credentials?: { accessKeyId: string; secretAccessKey: string }) => {
  const sesClient = new SESv2Client({ region, credentials });

  return createTransport({ SES: { sesClient, SendEmailCommand } });
};
