require('dotenv').config();
const fs = require('fs');
const OpenAI = require('openai');

const termo = process.argv[2] || 'Doing Business';

console.log(`🔍 Testando busca por: "${termo}"\n`);

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const vectors = JSON.parse(fs.readFileSync('./data/vectors.json', 'utf-8'));

console.log(`📊 Base: ${vectors.length} documentos\n`);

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

async function search() {
  try {
    console.log('Criando embedding...');
    const response = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: termo,
    });

    const queryEmbedding = response.data[0].embedding;
    console.log(`✓ Embedding criado (${queryEmbedding.length} dims)\n`);

    console.log('Calculando similaridades...\n');
    
    const results = vectors
      .map(v => ({
        name: v.name,
        category: v.category,
        similarity: cosineSimilarity(queryEmbedding, v.embedding),
        webUrl: v.webUrl
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 20);

    console.log('📋 Top 20 resultados:\n');
    
    results.forEach((r, i) => {
      const percent = (r.similarity * 100).toFixed(2);
      const emoji = r.similarity > 0.3 ? '✅' : r.similarity > 0.2 ? '⚠️' : '❌';
      console.log(`${emoji} ${i + 1}. ${r.name}`);
      console.log(`   Similaridade: ${percent}%`);
      console.log(`   Categoria: ${r.category}`);
      console.log('');
    });

    const acimaDe30 = results.filter(r => r.similarity > 0.3).length;
    const acimaDe20 = results.filter(r => r.similarity > 0.2).length;
    
    console.log('📊 Resumo:');
    console.log(`   Acima de 30%: ${acimaDe30}`);
    console.log(`   Acima de 20%: ${acimaDe20}`);
    console.log(`   Acima de 10%: ${results.filter(r => r.similarity > 0.1).length}`);
    
    if (acimaDe30 === 0) {
      console.log('\n⚠️  Nenhum resultado com similaridade > 30%');
      console.log('   Isso é esperado para termos muito específicos.');
      console.log('   Tente buscas mais genéricas como:');
      console.log('   - "projeto de lei"');
      console.log('   - "custos empresas"');
      console.log('   - "segurança jurídica"');
    }

  } catch (error) {
    console.error('❌ Erro:', error.message);
  }
}

search();
