# Overview

This is a fork of the open-source [Documenso](https://github.com/documenso/documenso) project. It is a document signing application.

# Getting started developing

## Starting the dev server

Before starting up the project locally, install Node 24 and npm 11.19.1. Also, Docker will need to be running.

Run `cd docker/development && ./cert_gen.sh && cd ../..` to create the development certificate. It also creates the directories necessary and moves the certificate to the appropriate place.

Go to [Random Key Generation](https://randomkeygen.com/) and pick three "CodeIgnitor Encryption Keys" to use for the two private encryption keys and NEXTAUTH_SECRET.

Create an `.env` file wiht the key substitutions that looks like

```
NEXT_PRIVATE_ENCRYPTION_KEY={32_CHARS_LONG}
NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY={32_CHARS_LONG}
NEXT_PUBLIC_DISABLE_SIGNUP=true
NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000
NEXT_PRIVATE_INTERNAL_WEBAPP_URL=http://localhost:3000
NEXTAUTH_SECRET={SECRET_PHRASE OR KEY GEN TOOL}
NEXT_PRIVATE_DATABASE_URL=postgres://documenso:password@localhost:54320/documenso
NEXT_PRIVATE_DIRECT_DATABASE_URL=postgres://documenso:password@localhost:54320/documenso
```

In the root of the project, run `npm run d`. This command runs many steps to install the packages, run a Docker compose script to start the Postgres database, and seed the database. The application will be accessible at localhost:3000.

The default username and password for the admin user is `admin@documenso.com` and `password`.

## MM email and AI settings

### Amazon SES

Both the system mailer and admin SES transports use the AWS SDK credential chain, which picks up the ECS task role on MM. Keep `NEXT_PRIVATE_SMTP_TRANSPORT=ses`, `NEXT_PRIVATE_SES_REGION`, `NEXT_PRIVATE_SMTP_FROM_NAME` and `NEXT_PRIVATE_SMTP_FROM_ADDRESS` configured for system mail such as signup and password resets. SST uses the From domain to scope the role's SES permissions.

The enterprise domain verification feature uses `NEXT_PRIVATE_SES_ACCESS_KEY_ID` and `NEXT_PRIVATE_SES_SECRET_ACCESS_KEY`. MM mail delivery ignores these keys. Leave them unset for sending.

For a separate sender, go to **Admin → Email Transports → Add transport** and select **Amazon SES**. Enter the name, From name, From address and AWS region. Its saved configuration contains only the type and region. The MM task role allows the deployment's sender domain in its AWS region (currently `us-west-2` for staging). Changing the region in the form does not grant permission or verify an identity.

Use **Send test** with `success@simulator.amazonses.com` before assigning the transport to an organisation or subscription claim. Check for SES acceptance. Clearing the claim restores the system mailer. Custom-domain senders continue to use the system mailer.

In **Settings → Notifications → Email Sender**, the default shows the From name and address of the transport assigned to the organisation. Without an assignment it shows the system sender. The default follows future changes to that assignment. Creating an admin transport alone leaves the menu unchanged. Extra options come from organisation addresses on active email domains. The menu requires the email domains feature. Verifying a domain in AWS SES alone does not add an option.

### Optional AI recipient and field detection

AI is hidden by default across settings, admin details, the editor and embeds. Both detection endpoints require an explicit deployment opt-in, a project ID, a key and the team's effective AI preference. Saved preferences survive disabling the deployment switch. Documenso v2.23.1 uses one Google Vertex API key per deployment. Teams can opt in or inherit an organisation preference. They do not supply individual keys. Both detectors request `gemini-3-flash-preview`. Check model access with a synthetic draft before enabling this on business documents.

**Data handling** — Detection sends rendered document pages and relevant recipient context to Google. The installed Vertex SDK uses a global Express endpoint in API key mode, even with `GOOGLE_VERTEX_LOCATION` set. The project ID gates the feature in Documenso. The key determines which Google account handles the request. Review retention, location and billing requirements before enabling it. The detection dialogs make a no-retention claim that this configuration alone cannot verify.

1. Use an approved Google Cloud project with Vertex AI enabled and a [Google Cloud API key compatible with the Express endpoint](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/start/api-keys). For a Google Workspace account, follow Google's standard Cloud key instructions and verify that the key works with this endpoint. Check [model access](https://docs.cloud.google.com/gemini/platform/models/gemini/3-flash). For local development, set `NEXT_PRIVATE_AI_FEATURES_ENABLED=true`, `GOOGLE_VERTEX_PROJECT_ID` and `GOOGLE_VERTEX_API_KEY` in the private server environment and restart.
2. For MM staging, pipe the key from the secret manager to `npx sst secret set GoogleVertexApiKey --stage staging` on stdin. Keep it out of arguments, GitHub variables, public env and logs. SST passes the value to the ECS task environment like the other app secrets. Restrict access to task definitions.
3. Set the **GitHub Environment variables** `GOOGLE_VERTEX_PROJECT_ID` and `NEXT_PRIVATE_AI_FEATURES_ENABLED=true` in `mm/staging`. The next v2 deployment reads the stage secret only when both are set. A direct SST deploy needs the same two variables in the deploy process. Leave production unset.
4. In **Team Settings → Document Preferences → AI Features**, enable one test team. Open a synthetic draft and verify recipient detection and field placement. Review suggestions before saving. For wider use, enable the organisation preference and choose **Inherit** on each participating team.
5. To disable instance-wide, set `NEXT_PRIVATE_AI_FEATURES_ENABLED=false` or remove it and redeploy. Check that `NEXT_PUBLIC_AI_FEATURES_ENABLED` is `false` in the deployed sign-in page. Review previously enabled teams before reactivating. Revoke the old key if retiring it. Rotating the secret also requires a deployment.

## One final step

The project comes from Documenso with Git hooks. Run `rm -rf .git/hooks && git config --unset core.hookspath` to remove.
