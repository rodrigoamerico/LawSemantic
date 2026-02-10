require('dotenv').config();
const fs = require('fs');

console.log('🔍 Verificando embeddings faltantes...\n');

const syncMetadataPath = './data/sync-metadata.json';
const vectorsPath = './data/vectors.json';

// Carrega os arquivos
let syncMetadata = {};
let vectors = [];

if (fs.existsSync(syncMetadataPath)) {
  syncMetadata = JSON.parse(fs.readFileSync(syncMetadataPath, 'utf-8'));
  console.log(`✓ sync-metadata.json: ${Object.keys(syncMetadata).length} arquivos registrados`);
} else {
  console.log('⚠️  sync-metadata.json não encontrado');
}

if (fs.existsSync(vectorsPath)) {
  try {
    vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));
    console.log(`✓ vectors.json: ${vectors.length} vetores encontrados`);
  } catch (error) {
    console.log('❌ vectors.json está corrompido ou vazio');
  }
} else {
  console.log('⚠️  vectors.json não encontrado');
}

// Cria um Set de IDs que já têm embeddings
const vectorIds = new Set(vectors.map(v => v.id));

// Verifica quais arquivos estão no sync-metadata mas não têm embeddings
const syncIds = Object.keys(syncMetadata);
const missingEmbeddings = syncIds.filter(id => !vectorIds.has(id));

console.log(`\n📊 Análise:`);
console.log(`   Arquivos em sync-metadata: ${syncIds.length}`);
console.log(`   Arquivos com embeddings: ${vectors.length}`);
console.log(`   Arquivos SEM embeddings: ${missingEmbeddings.length}`);

if (missingEmbeddings.length > 0) {
  console.log(`\n⚠️  Encontrados ${missingEmbeddings.length} arquivos sem embeddings!`);
  console.log('\n🔧 Solução recomendada:');
  console.log('   Opção 1 (Recomendada): Deletar sync-metadata.json e vectors.json');
  console.log('   rm data/sync-metadata.json data/vectors.json');
  console.log('   npm run ingest');
  console.log('');
  console.log('   Opção 2: Deletar apenas as entradas problemáticas');
  console.log('   node fix-missing-embeddings.js --fix');
} else if (syncIds.length === 0 && vectors.length === 0) {
  console.log('\n✅ Nenhum arquivo processado ainda. Execute:');
  console.log('   npm run ingest');
} else {
  console.log('\n✅ Todos os arquivos sincronizados têm embeddings!');
  console.log('   O sistema está consistente.');
}

// Se passou --fix, remove as entradas do sync-metadata que não têm embeddings
if (process.argv.includes('--fix') && missingEmbeddings.length > 0) {
  console.log('\n🔧 Removendo entradas sem embeddings do sync-metadata...');
  
  missingEmbeddings.forEach(id => {
    delete syncMetadata[id];
  });
  
  fs.writeFileSync(syncMetadataPath, JSON.stringify(syncMetadata, null, 2));
  console.log(`✅ Removidas ${missingEmbeddings.length} entradas do sync-metadata.json`);
  console.log('   Agora execute: npm run ingest');
  console.log('   O sistema vai reprocessar apenas esses arquivos.');
}
