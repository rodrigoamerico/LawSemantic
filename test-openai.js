require('dotenv').config();
const OpenAI = require('openai');

console.log('🔍 Testando credenciais OpenAI...\n');

const apiKey = process.env.OPENAI_API_KEY;

if (!apiKey) {
  console.error('❌ OPENAI_API_KEY não encontrada no arquivo .env');
  process.exit(1);
}

console.log('✓ API Key encontrada');
console.log(`  Comprimento: ${apiKey.length} caracteres`);
console.log(`  Começa com: ${apiKey.substring(0, 7)}...`);

const openai = new OpenAI({ apiKey });

console.log('\n🧪 Testando modelo text-embedding-3-small...\n');

openai.embeddings.create({
  model: 'text-embedding-3-small',
  input: 'teste de conexão',
})
  .then(response => {
    console.log('✅ SUCESSO! Modelo text-embedding-3-small funcionando!');
    console.log(`   Embedding gerado com ${response.data[0].embedding.length} dimensões`);
    console.log('\n✓ Suas credenciais estão corretas e funcionando!');
    console.log('✓ Pode executar o ingest agora: npm run ingest\n');
  })
  .catch(error => {
    console.error('\n❌ ERRO ao testar embeddings:');
    console.error('Status:', error.status);
    console.error('Mensagem:', error.message);
    
    if (error.status === 401) {
      console.error('\n⚠️  Sua API key está INVÁLIDA ou EXPIRADA');
      console.error('Soluções:');
      console.error('1. Acesse: https://platform.openai.com/api-keys');
      console.error('2. Verifique se a key está correta');
      console.error('3. Crie uma nova key se necessário');
      console.error('4. Substitua no arquivo .env\n');
    } else if (error.status === 403) {
      console.error('\n⚠️  Sua API key NÃO TEM PERMISSÕES');
      console.error('Soluções:');
      console.error('1. Acesse: https://platform.openai.com/api-keys');
      console.error('2. Crie uma nova key com TODAS as permissões');
      console.error('3. Não use "Restricted keys" - use "All"');
      console.error('4. Substitua no arquivo .env\n');
    } else if (error.status === 429) {
      console.error('\n⚠️  Rate limit atingido');
      console.error('Aguarde alguns minutos e tente novamente\n');
    }
    
    process.exit(1);
  });
