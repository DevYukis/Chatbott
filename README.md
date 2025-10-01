# 🤖 Chatbot AI com Google Gemini

Um chatbot inteligente com capacidades de geração de código, desenvolvido em Node.js com Google Gemini API.

## ✨ Funcionalidades

- 💬 **Chat inteligente** com Google Gemini AI
- 📝 **Geração de código** em múltiplas linguagens
- 📁 **Download de arquivos** gerados
- 🎨 **Interface moderna** e responsiva
- 🔄 **Sistema de cache** para otimização
- 🚫 **Modo offline** quando quota excedida
- 🌐 **Detecção automática de porta**
- ⚡ **Rate limiting** inteligente

## 🚀 Instalação Rápida

1. **Clone o repositório**
```bash
git clone https://github.com/DevYukis/Chatbott.git
cd Chatbott
```

2. **Instale as dependências**
```bash
npm install
```

3. **Configure as variáveis de ambiente**
```bash
cp .env.example .env
# Edite o arquivo .env com sua API key do Google Gemini
```

4. **Inicie o servidor**
```bash
npm start
```

## 🔧 Scripts Disponíveis

- `npm start` - Inicia o servidor em produção
- `npm run dev` - Inicia em modo desenvolvimento com auto-reload
- `npm run debug` - Inicia com debugger habilitado
- `npm test` - Executa os testes
- `npm run lint` - Verifica código com ESLint

## 🌐 Configuração de Porta

O sistema detecta automaticamente uma porta disponível:

**Portas preferidas (em ordem):**
- 3000 (padrão)
- 3001, 3002
- 8000, 8080, 8888
- 5000, 4000

Se todas estiverem ocupadas, uma porta aleatória será usada.

## 📝 Variáveis de Ambiente

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `GEMINI_API_KEY` | - | **Obrigatório**: Sua chave da API Google Gemini |
| `PORT` | 3000 | Porta preferida do servidor |
| `HOST` | 0.0.0.0 | Host de bind do servidor |
| `NODE_ENV` | development | Ambiente (development/production) |
| `MAX_REQUESTS_PER_MINUTE` | 5 | Limite de requisições por minuto |
| `DEBUG_MEMORY` | false | Habilita logs de uso de memória |

## 🤖 Como Usar

### Chat Normal
- Digite qualquer pergunta ou mensagem
- O bot responderá como um assistente IA

### Gerar Código
Use comandos específicos para gerar arquivos:

```
criar um arquivo HTML
gerar código Python
fazer uma página web
criar script JavaScript
```

### Recursos Offline
Quando a quota da API esgotar, o bot ainda funciona com:
- Respostas básicas para perguntas comuns
- Templates de código pré-definidos
- Cache de respostas anteriores

## 🔧 Arquitetura

```
src/
├── index.js              # Servidor principal
├── services/
│   └── geminiService.js   # Integração com Google Gemini
└── utils/
    └── logger.js          # Sistema de logs

public/
├── index.html            # Interface do usuário
├── script.js             # Lógica do frontend
└── style.css             # Estilos

logs/
├── combined.log          # Todos os logs
└── error.log             # Apenas erros
```

## 🛡️ Recursos de Segurança

- ✅ Rate limiting por IP
- ✅ Validação de entrada
- ✅ Sanitização de código gerado
- ✅ Tratamento de erros robusto
- ✅ Logs de segurança

## 🌟 Modo Offline

Quando a quota da API Google Gemini é excedida, o sistema automaticamente:

1. **Cache**: Usa respostas em cache para perguntas repetidas
2. **Templates**: Gera arquivos usando templates pré-definidos
3. **Respostas básicas**: Mantém funcionalidade limitada

## 📊 Monitoramento

O sistema inclui logs detalhados:
- Conexões de clientes
- Requisições à API
- Erros e exceções
- Uso de memória (opcional)

## 🚀 Deploy

### Método 1: PM2 (Recomendado)
```bash
npm install -g pm2
npm run pm2:start
```

### Método 2: Docker
```bash
# Em desenvolvimento
docker build -t chatbot .
docker run -p 3000:3000 chatbot
```

### Método 3: Heroku
```bash
heroku create seu-chatbot
git push heroku main
```

## 🔍 Troubleshooting

### Porta já em uso
✅ **Solução automática**: O sistema encontra uma porta disponível

### Quota da API esgotada
✅ **Modo offline**: Funcionalidade limitada mas operacional

### Erro de memória
✅ **Monitoramento**: Use `DEBUG_MEMORY=true` para acompanhar

## 📚 API do Google Gemini

1. Acesse [Google AI Studio](https://aistudio.google.com/)
2. Crie uma nova API key
3. Adicione ao arquivo `.env`:
```bash
GEMINI_API_KEY=sua_chave_aqui
```

## 🤝 Contribuindo

1. Fork o projeto
2. Crie uma branch para sua feature
3. Commit suas mudanças
4. Push para a branch
5. Abra um Pull Request

## 📄 Licença

Este projeto está sob a licença ISC. Veja o arquivo [LICENSE](LICENSE) para detalhes.

## 👥 Suporte

- 📧 Email: suporte@chatbot.com
- 🐛 Issues: [GitHub Issues](https://github.com/DevYukis/Chatbott/issues)
- 📖 Documentação: [Wiki](https://github.com/DevYukis/Chatbott/wiki)

---

Desenvolvido com ❤️ usando Node.js e Google Gemini AI
