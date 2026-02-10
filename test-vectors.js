const fs = require('fs');

console.log('🔍 Verificação rápida dos vetores\n');

const vectorsPath = './data/vectors.json';

if (!fs.existsSync(vectorsPath)) {
  console.error('❌ vectors.json não encontrado');
  process.exit(1);
}

console.log('Lendo arquivo...');
const vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf-8'));

console.log(`\n📊 Total de vetores: ${vectors.length}`);

if (vectors.length === 0) {
  console.error('❌ Arquivo vazio!');
  process.exit(1);
}

// Verifica os primeiros 5
console.log('\n📝 Primeiros 5 vetores:\n');

vectors.slice(0, 5).forEach((v, i) => {
  console.log(`${i + 1}. ${v.name}`);
  console.log(`   ID: ${v.id}`);
  console.log(`   Categoria: ${v.category}`);
  console.log(`   WebURL: ${v.webUrl ? '✓' : '❌ FALTANDO'}`);
  console.log(`   Embedding: ${v.embedding ? (Array.isArray(v.embedding) ? `${v.embedding.length} dims` : '❌ NÃO É ARRAY') : '❌ FALTANDO'}`);
  
  if (v.embedding && v.embedding.length > 0) {
    console.log(`   Primeiro valor: ${v.embedding[0]}`);
    console.log(`   Tipo: ${typeof v.embedding[0]}`);
  }
  console.log('');
});

// Verifica problemas
console.log('🔍 Verificando problemas...\n');

const semEmbedding = vectors.filter(v => !v.embedding || v.embedding.length === 0);
const embeddingVazio = vectors.filter(v => v.embedding && v.embedding.every(val => val === 0));
const embeddingInvalido = vectors.filter(v => v.embedding && !Array.isArray(v.embedding));

console.log(`Vetores SEM embedding: ${semEmbedding.length}`);
console.log(`Vetores com embedding VAZIO (todos zeros): ${embeddingVazio.length}`);
console.log(`Vetores com embedding INVÁLIDO: ${embeddingInvalido.length}`);

if (semEmbedding.length > 0) {
  console.log('\n❌ PROBLEMA: Vetores sem embedding:');
  semEmbedding.slice(0, 5).forEach(v => console.log(`   - ${v.name}`));
}

if (embeddingVazio.length > 0) {
  console.log('\n❌ PROBLEMA: Embeddings vazios (todos zeros):');
  embeddingVazio.slice(0, 5).forEach(v => console.log(`   - ${v.name}`));
}

// Verifica dimensões
const dimensoes = vectors
  .filter(v => v.embedding && v.embedding.length > 0)
  .map(v => v.embedding.length);

if (dimensoes.length > 0) {
  const dimensoesUnicas = [...new Set(dimensoes)];
  console.log(`\n📏 Dimensões dos embeddings: ${dimensoesUnicas.join(', ')}`);
  
  if (dimensoesUnicas.length > 1) {
    console.log('⚠️  ATENÇÃO: Embeddings com dimensões diferentes!');
  }
}

// Resumo
console.log('\n' + '='.repeat(50));
if (semEmbedding.length === 0 && embeddingVazio.length === 0 && embeddingInvalido.length === 0) {
  console.log('✅ Estrutura dos vetores parece OK');
  console.log('\nPróximo passo: Execute o diagnóstico completo');
  console.log('node diagnostico.js');
} else {
  console.log('❌ Problemas encontrados nos vetores!');
  console.log('\n🔧 Solução: Reprocessar embeddings');
  console.log('rm data/vectors.json data/sync-metadata.json');
  console.log('npm run ingest');
}
