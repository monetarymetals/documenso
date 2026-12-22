/* eslint-disable turbo/no-undeclared-env-vars */
/* eslint-disable @typescript-eslint/consistent-type-assertions */
/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/triple-slash-reference */
/// <reference path="./.sst/platform/config.d.ts" />

const region = (process.env.AWS_REGION || 'us-west-2') as aws.Region;
export default $config({
  app(input) {
    return {
      name: 'documenso',
      removal: input?.stage === 'production' ? 'retain' : 'remove',
      protect: ['production'].includes(input?.stage),
      home: 'aws',
      providers: {
        aws: {
          region,
        },
      },
    };
  },
  async run() {
    const isProduction = $app.stage === 'production';
    const account = aws.getCallerIdentityOutput();

    // TODO: use static VPC get to obtain the existing VPC
    const vpc = new sst.aws.Vpc('DocumensoVpc');
    const cluster = new sst.aws.Cluster('DocumensoCluster', { vpc });

    // Database configuration
    const db = new sst.aws.Postgres('DocumensoDB', {
      vpc,
      multiAz: isProduction,
      dev: {
        database: 'documenso',
        username: 'documenso',
        password: 'password',
        port: 54320,
      },
      transform: {
        instance: {
          engineVersion: '16.13',
        },
      },
    });
    const fromAddress = process.env.NEXT_PRIVATE_SMTP_FROM_ADDRESS ?? 'noreply@documenso.com';
    const emailIdentity = fromAddress.split('@')[1];

    const api = new sst.aws.ApiGatewayV2('DocumensoApi', {
      vpc,
      ...(process.env.NEXT_PUBLIC_WEBAPP_URL
        ? { cors: { allowOrigins: [process.env.NEXT_PUBLIC_WEBAPP_URL] } }
        : {}),
    });
    const webAppUrl = process.env.NEXT_PUBLIC_WEBAPP_URL ?? api.url;
    const documentBucket = new sst.aws.Bucket('DocumensoDocumentBucket');

    // Secrets management - using SST secrets for better security
    const nextAuthSecret = new sst.Secret('NextAuthSecret');
    const encryptionKey = new sst.Secret('EncryptionKey');
    const encryptionSecondaryKey = new sst.Secret('EncryptionSecondaryKey');

    // Certificate handling - use SST secrets
    const signingCertificate = new sst.Secret('SigningCertificate');
    const signingPassphrase = new sst.Secret('SigningPassphrase');

    const appPort = 3000;
    // Build environment variables
    const environment: Record<string, string | $util.Output<string>> = {
      // Core application
      PORT: appPort.toString(),

      // Authentication
      NEXTAUTH_SECRET: nextAuthSecret.value,
      NEXT_PRIVATE_ENCRYPTION_KEY: encryptionKey.value,
      NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY: encryptionSecondaryKey.value,

      // URLs
      NEXT_PUBLIC_WEBAPP_URL: webAppUrl,
      NEXT_PRIVATE_INTERNAL_WEBAPP_URL: webAppUrl,

      // Database
      NEXT_PRIVATE_DATABASE_URL: $interpolate`postgres://${db.username}:${db.password}@${db.host}:${db.port}/${db.database}`,
      NEXT_PRIVATE_DIRECT_DATABASE_URL: $interpolate`postgres://${db.username}:${db.password}@${db.host}:${db.port}/${db.database}`,

      // File uploads - S3 configuration
      NEXT_PUBLIC_UPLOAD_TRANSPORT: 's3',
      NEXT_PRIVATE_UPLOAD_REGION: region,
      NEXT_PRIVATE_UPLOAD_BUCKET: documentBucket.name,

      // Signing configuration
      NEXT_PRIVATE_SIGNING_TRANSPORT: 'local',
      NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS: signingCertificate.value,
      NEXT_PRIVATE_SIGNING_PASSPHRASE: signingPassphrase.value,

      // SMTP configuration
      NEXT_PRIVATE_SMTP_TRANSPORT: process.env.NEXT_PRIVATE_SMTP_TRANSPORT ?? 'ses',
      NEXT_PRIVATE_SMTP_FROM_NAME: process.env.NEXT_PRIVATE_SMTP_FROM_NAME ?? 'Documenso',
      NEXT_PRIVATE_SMTP_FROM_ADDRESS: fromAddress,
      NEXT_PRIVATE_SES_REGION: region,

      // Feature flags
      NEXT_PUBLIC_DISABLE_SIGNUP: process.env.NEXT_PUBLIC_DISABLE_SIGNUP ?? 'true',
      NEXT_PUBLIC_DOCUMENT_SIZE_UPLOAD_LIMIT:
        process.env.NEXT_PUBLIC_DOCUMENT_SIZE_UPLOAD_LIMIT ?? '50',

      // Telemetry
      NEXT_TELEMETRY_DISABLED: '1',
    };

    // Add PostHog analytics if configured
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
      environment.NEXT_PUBLIC_POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    }

    if (process.env.NEXT_PRIVATE_AI_FEATURES_ENABLED === 'true' && process.env.GOOGLE_VERTEX_PROJECT_ID?.trim()) {
      environment.NEXT_PRIVATE_AI_FEATURES_ENABLED = 'true';
      environment.GOOGLE_VERTEX_PROJECT_ID = process.env.GOOGLE_VERTEX_PROJECT_ID;
      environment.GOOGLE_VERTEX_API_KEY = new sst.Secret('GoogleVertexApiKey').value;
    }

    // Service configuration
    const serviceConfig: sst.aws.ServiceArgs = {
      cluster,
      image: {
        dockerfile: 'docker/Dockerfile',
        context: '.',
      },
      link: [db, documentBucket],
      permissions: [
        {
          actions: ['ses:*'],
          resources: [
            $interpolate`arn:aws:ses:${region}:${account.accountId}:identity/${emailIdentity}`,
          ],
        },
      ],
      environment,
      serviceRegistry: {
        port: appPort,
      },
      scaling: {
        min: isProduction ? 2 : 1,
        max: isProduction ? 10 : 3,
      },
      memory: isProduction ? ('4 GB' as const) : ('2 GB' as const),
      cpu: isProduction ? ('2 vCPU' as const) : ('1 vCPU' as const),
      health: {
        command: ['CMD-SHELL', 'wget -q -O /dev/null http://127.0.0.1:3000/api/health'],
        startPeriod: '60 seconds' as const,
        timeout: '5 seconds' as const,
        interval: '30 seconds' as const,
        retries: 3,
      },
    };

    const service = new sst.aws.Service('DocumensoService', serviceConfig);

    // Configure API Gateway routing
    api.routePrivate('$default', service.nodes.cloudmapService.arn);
  },
});
