export async function getDocumentAsync(): Promise<{ canceled: true; assets: [] }> {
  return { canceled: true, assets: [] };
}
