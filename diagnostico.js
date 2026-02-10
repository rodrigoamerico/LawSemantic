require('dotenv').config();
const fs = require('fs');
const OpenAI = require('openai');

console.log('🔍 DIAGNÓSTICO DO SISTEMA DE BUSCA\n');
console.log('='  .repeat(50));

// 1. Verifica arquivo de vetores
console.log('\n1️⃣  Verificando arquivo de vetores...');
const vectorsPath = './data/vectors.json';

if (!fs.existsSync(vectorsPath)) {
  console.error('❌ ERRO: vectors.json não encontrado!');
  process.exit(1);
}

console.log('✓ Arquivo vectors.json existe');

let vectors;
try {
  const content = fs.readFileSync(vectorsPath, 'utf-8');
  vectors = JSON.parse(content);
  console.log(`✓ ${vectors.length} vetores carregados com sucesso`);
} catch (error) {
  console.error('❌ ERRO ao carregar vectors.json:', error.message);
  process.exit(1);
}

// 2. Verifica estrutura dos vetores
console.log('\n2️⃣  Verificando estrutura dos vetores...');

if (vectors.length === 0) {
  console.error('❌ ERRO: Nenhum vetor no arquivo!');
  process.exit(1);
}

const firstVector = vectors[0];
console.log('Exemplo do primeiro vetor:');
console.log('  ID:', firstVector.id);
console.log('  Nome:', firstVector.name);
console.log('  Categoria:', firstVector.category);
console.log('  Embedding:', firstVector.embedding ? `${firstVector.embedding.length} dimensões` : '❌ AUSENTE');
console.log('  WebURL:', firstVector.webUrl ? '✓' : '❌ AUSENTE');

// Verifica se todos têm embeddings
const semEmbedding = vectors.filter(v => !v.embedding || v.embedding.length === 0);
if (semEmbedding.length > 0) {
  console.error(`\n❌ PROBLEMA: ${semEmbedding.length} vetores SEM embeddings!`);
  console.log('Arquivos sem embedding:', semEmbedding.slice(0, 5).map(v => v.name));
} else {
  console.log('✓ Todos os vetores têm embeddings');
}

// Verifica dimensões
const dimensoes = new Set(vectors.map(v => v.embedding?.length));
console.log('✓ Dimensões dos embeddings:', Array.from(dimensoes));

// 3. Verifica categorias
console.log('\n3️⃣  Verificando categorias...');
const categorias = [...new Set(vectors.map(v => v.category))];
console.log('Categorias disponíveis:', categorias);
categorias.forEach(cat => {
  const count = vectors.filter(v => v.category === cat).length;
  console.log(`  - ${cat}: ${count} arquivos`);
});

// 4. Testa criação de embedding de busca
console.log('\n4️⃣  Testando criação de embedding para busca...');

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  console.error('❌ ERRO: OPENAI_API_KEY não encontrada no .env');
  process.exit(1);
}

const openai = new OpenAI({ apiKey });

async function testSearch() {
  try {
    console.log('Criando embedding de teste para: "projeto de lei"');
    
    const response = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: 'projeto de lei',
    });

    const queryEmbedding = response.data[0].embedding;
    console.log(`✓ Embedding criado: ${queryEmbedding.length} dimensões`);

    // 5. Testa similaridade
    console.log('\n5️⃣  Testando cálculo de similaridade...');

    function cosineSimilarity(a, b) {
      if (!a || !b || a.length === 0 || b.length === 0) return 0;
      
      let dotProduct = 0;
      let normA = 0;
      let normB = 0;

      for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }

      return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
    }

    const similarities = vectors
      .map(v => ({
        name: v.name,
        category: v.category,
        similarity: cosineSimilarity(queryEmbedding, v.embedding)
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 10);

    console.log('\nTop 10 resultados para "projeto de lei":');
    similarities.forEach((s, i) => {
      console.log(`  ${i + 1}. ${s.name} (${s.category}) - Similaridade: ${(s.similarity * 100).toFixed(2)}%`);
    });

    const maxSim = Math.max(...similarities.map(s => s.similarity));
    const minSim = Math.min(...similarities.map(s => s.similarity));

    console.log(`\n📊 Estatísticas de similaridade:`);
    console.log(`   Máxima: ${(maxSim * 100).toFixed(2)}%`);
    console.log(`   Mínima: ${(minSim * 100).toFixed(2)}%`);
    console.log(`   Acima de 30%: ${similarities.filter(s => s.similarity > 0.3).length}`);

    if (maxSim < 0.3) {
      console.log('\n⚠️  PROBLEMA DETECTADO:');
      console.log('   Todas as similaridades estão abaixo de 30%!');
      console.log('   Isso significa que os embeddings podem estar incorretos.');
      console.log('\n🔧 Possíveis causas:');
      console.log('   1. Embeddings foram criados com modelo diferente');
      console.log('   2. Embeddings estão corrompidos');
      console.log('   3. Conteúdo extraído dos arquivos está vazio');
      
      console.log('\n💡 Solução:');
      console.log('   rm data/vectors.json data/sync-metadata.json');
      console.log('   npm run ingest');
    } else {
      console.log('\n✅ Sistema funcionando corretamente!');
      console.log('   Os embeddings estão corretos e a busca deveria funcionar.');
      
      console.log('\n🔍 Verifique:');
      console.log('   1. O servidor está usando a mesma OPENAI_API_KEY?');
      console.log('   2. O servidor está lendo o arquivo vectors.json correto?');
      console.log('   3. Há erros no console do navegador?');
    }

  } catch (error) {
    console.error('\n❌ ERRO ao testar busca:', error.message);
    
    if (error.status === 401 || error.status === 403) {
      console.log('\n⚠️  Problema com a API Key da OpenAI');
      console.log('   A chave usada no teste pode ser diferente da usada no ingest');
    }
  }
}

testSearch().catch(console.error);
