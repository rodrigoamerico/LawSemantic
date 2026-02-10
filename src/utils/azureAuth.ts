import { ClientSecretCredential } from '@azure/identity';
import { Client } from '@microsoft/microsoft-graph-client';
import { TokenCredentialAuthenticationProvider } from '@microsoft/microsoft-graph-client/authProviders/azureTokenCredentials';

let graphClient: Client | null = null;
let tokenExpiry: Date | null = null;

export async function getGraphClient(): Promise<Client> {
  // Verifica se o token ainda é válido (com margem de 5 minutos)
  if (graphClient && tokenExpiry && tokenExpiry > new Date(Date.now() + 5 * 60 * 1000)) {
    return graphClient;
  }

  const credential = new ClientSecretCredential(
    process.env.AZURE_TENANT_ID!,
    process.env.AZURE_CLIENT_ID!,
    process.env.AZURE_CLIENT_SECRET!
  );

  const authProvider = new TokenCredentialAuthenticationProvider(credential, {
    scopes: ['https://graph.microsoft.com/.default']
  });

  graphClient = Client.initWithMiddleware({
    authProvider,
  });

  // Define a expiração do token (1 hora a partir de agora)
  tokenExpiry = new Date(Date.now() + 60 * 60 * 1000);

  return graphClient;
}

export async function refreshTokenIfNeeded(): Promise<void> {
  await getGraphClient();
}
