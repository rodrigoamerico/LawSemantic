require('dotenv').config();
console.log('OPENAI_API_KEY:', process.env.OPENAI_API_KEY ? 'Definida ✓' : 'Não encontrada ✗');
console.log('Tamanho:', process.env.OPENAI_API_KEY?.length || 0);
