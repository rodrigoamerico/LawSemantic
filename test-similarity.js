require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const OpenAI = require('openai');

const db = new sqlite3.Database('./data/vectors.db');
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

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

async function testSearch() {
  const query = 'Reajuste Funcionário Público';
  
  console.log(`🔍 Testando: "${query}"\n`);
  
  // Cria embedding
  console.log('Criando embedding...');
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: query,
  });
  
  const queryEmbedding = response.data[0].embedding;
  console.log(`✓ Embedding criado (${queryEmbedding.length} dims)\n`);
  
  // Carrega chunks
  console.log('Carregando chunks do banco...');
  db.all('SELECT * FROM chunks LIMIT 10000', [], (err, rows) => {
    if (err) {
      console.error('Erro:', err);
      db.close();
      return;
    }
    
    console.log(`✓ ${rows.length} chunks carregados\n`);
    
    // Calcula similaridades
    const similarities = [];
    
    for (const row of rows) {
      const embedding = Array.from(new Float32Array(row.embedding.buffer));
      const similarity = cosineSimilarity(queryEmbedding, embedding);
      
      similarities.push({
        fileId: row.fileId,
        fileName: row.fileName,
        similarity: similarity,
        text: row.chunkText.substring(0, 100)
      });
    }
    
    // Ordena
    similarities.sort((a, b) => b.similarity - a.similarity);
    
    // Estatísticas
    const sims = similarities.map(s => s.similarity);
    const mean = sims.reduce((a, b) => a + b, 0) / sims.length;
    const stdDev = Math.sqrt(
      sims.reduce((sq, n) => sq + Math.pow(n - mean, 2), 0) / sims.length
    );
    const dynamicThreshold = Math.max(0.55, mean + (2 * stdDev));
    
    console.log('📊 Estatísticas:');
    console.log(`   Total chunks analisados: ${similarities.length}`);
    console.log(`   Similaridade média: ${(mean * 100).toFixed(2)}%`);
    console.log(`   Desvio padrão: ${(stdDev * 100).toFixed(2)}%`);
    console.log(`   Threshold dinâmico: ${(dynamicThreshold * 100).toFixed(2)}%`);
    console.log(`   Mínimo: ${(Math.min(...sims) * 100).toFixed(2)}%`);
    console.log(`   Máximo: ${(Math.max(...sims) * 100).toFixed(2)}%\n`);
    
    // Conta resultados por threshold
    const above30 = similarities.filter(s => s.similarity > 0.30).length;
    const above40 = similarities.filter(s => s.similarity > 0.40).length;
    const above50 = similarities.filter(s => s.similarity > 0.50).length;
    const above55 = similarities.filter(s => s.similarity > 0.55).length;
    const aboveDynamic = similarities.filter(s => s.similarity >= dynamicThreshold).length;
    
    console.log('📈 Chunks acima de threshold:');
    console.log(`   > 30%: ${above30}`);
    console.log(`   > 40%: ${above40}`);
    console.log(`   > 50%: ${above50}`);
    console.log(`   > 55%: ${above55}`);
    console.log(`   > ${(dynamicThreshold * 100).toFixed(1)}% (dinâmico): ${aboveDynamic}\n`);
    
    // Agrupa por arquivo
    const fileMap = new Map();
    for (const item of similarities) {
      if (item.similarity >= dynamicThreshold) {
        const existing = fileMap.get(item.fileId);
        if (!existing || item.similarity > existing.similarity) {
          fileMap.set(item.fileId, item);
        }
      }
    }
    
    console.log(`📁 Arquivos únicos: ${fileMap.size}\n`);
    
    // Top 10
    console.log('🏆 Top 10 resultados:');
    similarities.slice(0, 10).forEach((s, i) => {
      console.log(`${i + 1}. ${s.fileName}`);
      console.log(`   Similaridade: ${(s.similarity * 100).toFixed(2)}%`);
      console.log(`   Texto: ${s.text}...`);
      console.log('');
    });
    
    db.close();
  });
}

testSearch().catch(console.error);
