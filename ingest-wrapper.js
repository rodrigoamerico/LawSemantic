#!/usr/bin/env node

// Força o carregamento do .env ANTES de qualquer outra coisa
require('dotenv').config({ path: __dirname + '/.env' });

// Verifica se a chave está presente
if (!process.env.OPENAI_API_KEY) {
  console.error('❌ ERRO: OPENAI_API_KEY não encontrada no arquivo .env');
  console.error('Certifique-se de que o arquivo .env existe e contém:');
  console.error('OPENAI_API_KEY=sua_chave_aqui');
  process.exit(1);
}

console.log('✓ OPENAI_API_KEY carregada com sucesso');
console.log('Iniciando ingestão...\n');

// Agora executa o ingest
require('ts-node').register();
require('./src/ingest.ts');
