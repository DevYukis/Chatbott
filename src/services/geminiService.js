const { GoogleGenerativeAI } = require('@google/generative-ai');
const { logger } = require('../utils/logger');

class GeminiService {
    constructor() {
        this.genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        this.model = this.genAI.getGenerativeModel({ 
            model: "gemini-1.5-flash",
            generationConfig: {
                temperature: 0.7,
                topK: 40,
                topP: 0.95,
                maxOutputTokens: 8192,
            }
        });

        // ✅ Sistema de rate limiting
        this.requestCount = 0;
        this.lastResetTime = Date.now();
        this.maxRequestsPerMinute = 5; // Limite conservador
        this.quotaExceeded = false;
        this.quotaResetTime = null;

        // ✅ Cache simples para respostas comuns
        this.responseCache = new Map();
        this.cacheTimeout = 30 * 60 * 1000; // 30 minutos
        
        // ✅ Prompt system melhorado para assistente IA
        this.systemPrompt = `
Você é um assistente de IA útil e inteligente. Responda de forma natural e conversacional.

REGRAS IMPORTANTES:
1. Para mensagens simples como "test", "oi", "olá" - responda de forma breve e natural
2. Para perguntas sobre conceitos - explique de forma didática  
3. APENAS gere código quando houver palavras-chave MUITO ESPECÍFICAS de criação

PALAVRAS-CHAVE PARA GERAR CÓDIGO (use o formato especial):
- "criar" ou "crie" + tipo de arquivo
- "gerar" + código/arquivo
- "fazer" ou "faça" + tipo de arquivo
- "escrever" ou "escreva" + código/arquivo
- "desenvolver" ou "desenvolva" + aplicação/site

FORMATO PARA CÓDIGO (apenas quando solicitado explicitamente):
[ARQUIVO_INICIO]
FILENAME: nome_do_arquivo.extensao
LANGUAGE: linguagem
DESCRIPTION: breve descrição
[CODIGO_INICIO]
código aqui
[CODIGO_FIM]
[ARQUIVO_FIM]

EXEMPLOS:
✅ "escreva um mini site em html" → GERAR código
✅ "criar um arquivo Python" → GERAR código
✅ "fazer uma página web" → GERAR código
❌ "test" → resposta simples: "Olá! Como posso ajudar?"
❌ "como funciona HTML?" → explicação sem código
❌ "o que é Python?" → explicação sem código

Seja natural e útil!

EXEMPLO de resposta para "criar um arquivo HTML":

"Vou criar um arquivo HTML básico para você. Este arquivo terá uma estrutura completa com:
- DOCTYPE HTML5
- Meta tags essenciais
- CSS básico incorporado
- Estrutura semântica

[ARQUIVO_INICIO]
FILENAME: index.html
LANGUAGE: html
DESCRIPTION: Página HTML básica com estrutura semântica
[CODIGO_INICIO]
<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Minha Página</title>
</head>
<body>
    <h1>Olá, Mundo!</h1>
</body>
</html>
[CODIGO_FIM]
[ARQUIVO_FIM]

O arquivo criado inclui as melhores práticas de HTML5, com charset UTF-8 para suporte a acentos e viewport responsivo para dispositivos móveis."

Para outras perguntas, responda normalmente como assistente IA.
        `;
    }

    async processMessage(message) {
        try {
            // Validação de entrada
            if (!message || message.trim().length === 0) {
                return {
                    type: 'text_response',
                    message: 'Por favor, envie uma mensagem válida.',
                    files: [],
                    originalMessage: message
                };
            }

            // ✅ Verifica cache primeiro
            const cacheKey = message.toLowerCase().trim();
            const cachedResponse = this.getCachedResponse(cacheKey);
            if (cachedResponse) {
                logger.info('Resposta obtida do cache');
                return cachedResponse;
            }

            // ✅ Verifica se a quota foi excedida
            if (this.quotaExceeded) {
                return this.getOfflineResponse(message);
            }

            // ✅ Verifica rate limiting
            if (!this.canMakeRequest()) {
                return {
                    type: 'error_response',
                    message: 'Muitas requisições. Aguarde um momento antes de tentar novamente.',
                    files: [],
                    originalMessage: message
                };
            }

            // ✅ Combina system prompt com mensagem do usuário
            const fullPrompt = `${this.systemPrompt}\n\nUsuário: ${message}`;
            
            // Incrementa contador de requisições
            this.requestCount++;
            
            const result = await this.model.generateContent(fullPrompt);
            const response = await result.response;
            let text = response.text();

            logger.info('Mensagem processada com sucesso');
            
            // ✅ Processa a resposta para extrair metadados de arquivo
            const processedResponse = this.processResponse(text, message);
            
            // ✅ Armazena no cache
            this.setCachedResponse(cacheKey, processedResponse);
            
            return processedResponse;
            
        } catch (error) {
            logger.error('Erro ao processar mensagem:', error);
            
            // ✅ Tratamento específico para quota excedida
            if (error.message?.includes('429') || error.message?.includes('quota')) {
                this.quotaExceeded = true;
                this.quotaResetTime = Date.now() + (24 * 60 * 60 * 1000); // Reset em 24h
                
                return {
                    type: 'error_response',
                    message: 'Limite diário da API atingido. O serviço voltará a funcionar amanhã. Algumas respostas básicas ainda estão disponíveis.',
                    files: [],
                    originalMessage: message
                };
            }
            
            // Outros tratamentos de erro...
            if (error.message?.includes('API key')) {
                return {
                    type: 'error_response',
                    message: 'Erro de autenticação. Verifique a configuração da API key.',
                    files: [],
                    originalMessage: message
                };
            }
            
            if (error.message?.includes('SAFETY')) {
                return {
                    type: 'text_response',
                    message: 'Desculpe, não posso ajudar com esse tipo de conteúdo por questões de segurança.',
                    files: [],
                    originalMessage: message
                };
            }

            if (error.message?.includes('network') || error.message?.includes('timeout')) {
                return {
                    type: 'error_response',
                    message: 'Erro de conexão. Verifique sua internet e tente novamente.',
                    files: [],
                    originalMessage: message
                };
            }
            
            return {
                type: 'error_response',
                message: 'Desculpe, houve um erro ao processar sua mensagem. Tente novamente.',
                files: [],
                originalMessage: message
            };
        }
    }

    // ✅ NOVA FUNÇÃO: Verifica se pode fazer requisição (rate limiting)
    canMakeRequest() {
        const now = Date.now();
        const oneMinute = 60 * 1000;
        
        // Reset contador a cada minuto
        if (now - this.lastResetTime > oneMinute) {
            this.requestCount = 0;
            this.lastResetTime = now;
        }
        
        return this.requestCount < this.maxRequestsPerMinute;
    }

    // ✅ NOVA FUNÇÃO: Obtém resposta do cache
    getCachedResponse(key) {
        const cached = this.responseCache.get(key);
        if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
            return cached.response;
        }
        
        // Remove cache expirado
        if (cached) {
            this.responseCache.delete(key);
        }
        
        return null;
    }

    // ✅ NOVA FUNÇÃO: Armazena resposta no cache
    setCachedResponse(key, response) {
        // Limita o tamanho do cache
        if (this.responseCache.size > 100) {
            const firstKey = this.responseCache.keys().next().value;
            this.responseCache.delete(firstKey);
        }
        
        this.responseCache.set(key, {
            response: response,
            timestamp: Date.now()
        });
    }

    // ✅ NOVA FUNÇÃO: Resposta offline quando quota excedida
    getOfflineResponse(message) {
        const lowerMessage = message.toLowerCase();
        
        // Respostas para perguntas comuns
        const offlineResponses = {
            'oi': 'Olá! No momento estou com limite de API atingido, mas posso te ajudar com algumas respostas básicas.',
            'olá': 'Oi! Devido ao limite da API, tenho funcionalidade limitada hoje.',
            'test': 'Sistema funcionando em modo offline devido ao limite da API.',
            'como você está': 'Estou funcionando em modo limitado devido ao limite diário da API.',
            'help': 'Estou temporariamente limitado devido à quota da API. Posso responder perguntas básicas.',
            'ajuda': 'No momento tenho funcionalidade limitada devido ao limite da API.'
        };

        // Busca resposta offline
        for (const [key, response] of Object.entries(offlineResponses)) {
            if (lowerMessage.includes(key)) {
                return {
                    type: 'text_response',
                    message: response,
                    files: [],
                    originalMessage: message
                };
            }
        }

        // Verifica se é solicitação de código
        if (this.isCodeRequest(message)) {
            return this.getOfflineCodeResponse(message);
        }

        // Resposta padrão offline
        return {
            type: 'text_response',
            message: 'Desculpe, atingi o limite diário da API do Google Gemini. O serviço voltará a funcionar normalmente amanhã. Por enquanto, posso ajudar com respostas básicas.',
            files: [],
            originalMessage: message
        };
    }

    // ✅ NOVA FUNÇÃO: Resposta de código offline
    getOfflineCodeResponse(message) {
        const templates = this.getCodeTemplates();
        const lowerMessage = message.toLowerCase();

        // Detecta tipo de arquivo solicitado
        if (lowerMessage.includes('html')) {
            return {
                type: 'code_response',
                message: 'Arquivo HTML básico gerado (modo offline):',
                files: [templates.html],
                originalMessage: message
            };
        }

        if (lowerMessage.includes('css')) {
            return {
                type: 'code_response',
                message: 'Arquivo CSS básico gerado (modo offline):',
                files: [templates.css],
                originalMessage: message
            };
        }

        if (lowerMessage.includes('javascript') || lowerMessage.includes('js')) {
            return {
                type: 'code_response',
                message: 'Arquivo JavaScript básico gerado (modo offline):',
                files: [templates.js],
                originalMessage: message
            };
        }

        if (lowerMessage.includes('python') || lowerMessage.includes('py')) {
            return {
                type: 'code_response',
                message: 'Arquivo Python básico gerado (modo offline):',
                files: [templates.python],
                originalMessage: message
            };
        }

        // Template genérico
        return {
            type: 'code_response',
            message: 'Arquivo básico gerado (modo offline):',
            files: [templates.html],
            originalMessage: message
        };
    }

    // ✅ NOVA FUNÇÃO: Templates de código básicos
    getCodeTemplates() {
        return {
            html: {
                filename: 'index.html',
                language: 'html',
                description: 'Página HTML básica (template offline)',
                size: '0.5 KB',
                code: `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Minha Página</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 20px;
            background-color: #f4f4f4;
        }
        .container {
            max-width: 800px;
            margin: 0 auto;
            background: white;
            padding: 20px;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        h1 {
            color: #333;
            text-align: center;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Bem-vindo!</h1>
        <p>Esta é uma página HTML básica criada pelo chatbot.</p>
        <p>Você pode editar este código conforme necessário.</p>
    </div>
</body>
</html>`,
                id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
            },

            css: {
                filename: 'style.css',
                language: 'css',
                description: 'Arquivo CSS básico (template offline)',
                size: '0.3 KB',
                code: `/* Reset básico */
* {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}

body {
    font-family: 'Arial', sans-serif;
    line-height: 1.6;
    color: #333;
    background-color: #f4f4f4;
}

.container {
    max-width: 1200px;
    margin: 0 auto;
    padding: 20px;
}

h1, h2, h3 {
    margin-bottom: 20px;
    color: #2c3e50;
}

p {
    margin-bottom: 15px;
}

.btn {
    display: inline-block;
    padding: 10px 20px;
    background-color: #3498db;
    color: white;
    text-decoration: none;
    border-radius: 5px;
    transition: background-color 0.3s;
}

.btn:hover {
    background-color: #2980b9;
}`,
                id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
            },

            js: {
                filename: 'script.js',
                language: 'javascript',
                description: 'Arquivo JavaScript básico (template offline)',
                size: '0.2 KB',
                code: `// Script JavaScript básico
document.addEventListener('DOMContentLoaded', function() {
    console.log('Página carregada!');
    
    // Função de exemplo
    function saudar(nome) {
        return \`Olá, \${nome}! Bem-vindo à página.\`;
    }
    
    // Exemplo de uso
    const nomeUsuario = 'Visitante';
    console.log(saudar(nomeUsuario));
    
    // Adicionar interatividade básica
    const botoes = document.querySelectorAll('.btn');
    botoes.forEach(botao => {
        botao.addEventListener('click', function(e) {
            e.preventDefault();
            alert('Botão clicado!');
        });
    });
});

// Função utilitária
function formatarData(data) {
    return data.toLocaleDateString('pt-BR');
}

// Exemplo de classe
class MinhaClasse {
    constructor(nome) {
        this.nome = nome;
    }
    
    apresentar() {
        return \`Meu nome é \${this.nome}\`;
    }
}`,
                id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
            },

            python: {
                filename: 'main.py',
                language: 'python',
                description: 'Arquivo Python básico (template offline)',
                size: '0.3 KB',
                code: `#!/usr/bin/env python3
# -*- coding: utf-8 -*-

"""
Script Python básico
Criado pelo chatbot em modo offline
"""

def main():
    """Função principal do programa"""
    print("Olá! Este é um script Python básico.")
    
    # Exemplo de variáveis
    nome = "Usuário"
    idade = 25
    
    # Exemplo de string formatting
    mensagem = f"Olá {nome}, você tem {idade} anos."
    print(mensagem)
    
    # Exemplo de lista
    frutas = ["maçã", "banana", "laranja"]
    print("Frutas disponíveis:")
    for fruta in frutas:
        print(f"- {fruta}")
    
    # Exemplo de dicionário
    pessoa = {
        "nome": nome,
        "idade": idade,
        "cidade": "São Paulo"
    }
    
    print(f"Dados da pessoa: {pessoa}")

def calcular(a, b):
    """Função de exemplo para cálculos"""
    return {
        "soma": a + b,
        "subtracao": a - b,
        "multiplicacao": a * b,
        "divisao": a / b if b != 0 else "Erro: divisão por zero"
    }

if __name__ == "__main__":
    main()
    
    # Exemplo de uso da função calcular
    resultado = calcular(10, 5)
    print(f"Resultado dos cálculos: {resultado}")`,
                id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
            }
        };
    }

    // ✅ NOVA FUNÇÃO: Processa resposta e extrai arquivos (mais conservadora)
    processResponse(response, originalMessage) {
        // Primeiro verifica se contém marcadores explícitos de arquivo
        const filePattern = /\[ARQUIVO_INICIO\]([\s\S]*?)\[ARQUIVO_FIM\]/g;
        const files = [];
        let cleanResponse = response;
        let match;

        while ((match = filePattern.exec(response)) !== null) {
            const fileContent = match[1];
            const fileData = this.parseFileContent(fileContent, originalMessage);
            
            if (fileData) {
                files.push(fileData);
                // Remove o bloco de arquivo da resposta
                cleanResponse = cleanResponse.replace(match[0], '');
            }
        }

        // Se encontrou arquivos explícitos, retorna como resposta de código
        if (files.length > 0) {
            return {
                type: 'code_response',
                message: cleanResponse.trim() || 'Arquivos gerados com sucesso!',
                files: files,
                originalMessage: originalMessage
            };
        }

        // ✅ MUDANÇA: Só tenta detectar código implícito se a mensagem for claramente uma solicitação de código
        if (this.isCodeRequest(originalMessage)) {
            const codeBlocks = this.detectCodeBlocks(response);
            if (codeBlocks.length > 0) {
                return {
                    type: 'code_response',
                    message: response,
                    files: codeBlocks.map(block => this.convertToFileData(block, originalMessage)),
                    originalMessage: originalMessage
                };
            }
        }

        // ✅ PADRÃO: Resposta normal de assistente IA
        return {
            type: 'text_response',
            message: response,
            files: [],
            originalMessage: originalMessage
        };
    }

    // ✅ NOVA FUNÇÃO: Parse do conteúdo do arquivo
    parseFileContent(content, originalMessage) {
        const lines = content.split('\n');
        let filename = null;
        let language = null;
        let description = '';
        let size = null;
        let code = '';
        let inCode = false;

        for (const line of lines) {
            const trimmed = line.trim();
            
            if (trimmed.startsWith('FILENAME:')) {
                filename = trimmed.replace('FILENAME:', '').trim();
            } else if (trimmed.startsWith('LANGUAGE:')) {
                language = trimmed.replace('LANGUAGE:', '').trim();
            } else if (trimmed.startsWith('DESCRIPTION:')) {
                description = trimmed.replace('DESCRIPTION:', '').trim();
            } else if (trimmed.startsWith('SIZE:')) {
                size = trimmed.replace('SIZE:', '').trim();
            } else if (trimmed === '[CODIGO_INICIO]') {
                inCode = true;
            } else if (trimmed === '[CODIGO_FIM]') {
                inCode = false;
            } else if (inCode) {
                code += line + '\n';
            }
        }

        if (!filename || !code.trim()) {
            return null;
        }

        return {
            filename: filename,
            language: language || this.detectLanguage(filename, code),
            description: description || 'Arquivo gerado pela IA',
            size: size || this.calculateSize(code),
            code: code.trim(),
            id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        };
    }

    // ✅ NOVA FUNÇÃO: Detecta blocos de código tradicionais
    detectCodeBlocks(text) {
        const blocks = [];
        const codeBlockRegex = /```(\w+)?\s*\n?([\s\S]*?)```/g;
        let match;

        while ((match = codeBlockRegex.exec(text)) !== null) {
            const language = match[1] || 'text';
            const code = match[2].trim();
            
            if (code) {
                blocks.push({
                    language: language,
                    code: code
                });
            }
        }

        return blocks;
    }

    // ✅ NOVA FUNÇÃO: Converte bloco de código em dados de arquivo
    convertToFileData(block, originalMessage) {
        const filename = this.generateFilename(block.language, block.code, originalMessage);
        
        return {
            filename: filename,
            language: block.language,
            description: `Arquivo ${block.language} gerado pela IA`,
            size: this.calculateSize(block.code),
            code: block.code,
            id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
        };
    }

    // ✅ NOVA FUNÇÃO: Verifica se é solicitação de código (mais restritiva)
    isCodeRequest(message) {
        const lowerMessage = message.toLowerCase().trim();
        
        // Ignora mensagens muito curtas ou de teste
        if (lowerMessage.length < 10 || 
            ['test', 'teste', 'oi', 'olá', 'hello', 'hi'].includes(lowerMessage)) {
            return false;
        }
        
        // Palavras-chave muito específicas para código/arquivo
        const explicitCodeKeywords = [
            'criar arquivo', 'criar um arquivo', 'crie um arquivo',
            'gerar arquivo', 'gere um arquivo', 
            'fazer arquivo', 'faça um arquivo',
            'escrever arquivo', 'escreva um arquivo',
            'criar código', 'gerar código', 'fazer código', 'escrever código',
            'criar script', 'gerar script', 'fazer script', 'escrever script',
            'criar programa', 'gerar programa', 'fazer programa', 'escrever programa',
            'criar site', 'fazer site', 'gerar site', 'escrever site',
            'criar página', 'fazer página', 'gerar página', 'escrever página',
            'desenvolver um', 'desenvolva um', 'desenvolver uma', 'desenvolva uma',
            'mini site', 'página web', 'aplicação web'
        ];
        
        // Verifica combinações de verbos + substantivos
        const verbs = ['criar', 'crie', 'gerar', 'gere', 'fazer', 'faça', 'escrever', 'escreva', 'desenvolver', 'desenvolva'];
        const nouns = ['arquivo', 'código', 'script', 'programa', 'site', 'página', 'aplicação', 'app', 'sistema'];
        
        // Verifica se tem verbo + substantivo
        const hasVerbNoun = verbs.some(verb => 
            nouns.some(noun => 
                lowerMessage.includes(`${verb} um ${noun}`) || 
                lowerMessage.includes(`${verb} uma ${noun}`) ||
                lowerMessage.includes(`${verb} ${noun}`)
            )
        );
        
        // Extensões de arquivo específicas
        const fileExtensions = [
            '.html', '.css', '.js', '.py', '.java', '.php', '.cpp', '.c',
            'index.html', 'style.css', 'script.js', 'main.py', 'app.js'
        ];
        
        // Verifica palavras-chave explícitas
        const hasExplicitKeyword = explicitCodeKeywords.some(keyword => 
            lowerMessage.includes(keyword)
        );
        
        // Verifica extensões de arquivo
        const hasFileExtension = fileExtensions.some(ext => 
            lowerMessage.includes(ext)
        );
        
        // Linguagens de programação mencionadas com intenção de criar
        const programmingLanguages = ['html', 'css', 'javascript', 'python', 'java', 'php', 'react', 'vue', 'angular'];
        const hasLanguageWithIntent = programmingLanguages.some(lang => {
            const langPattern = new RegExp(`(criar|gerar|fazer|escrever).{0,20}${lang}`, 'i');
            return langPattern.test(lowerMessage);
        });
        
        // Só considera código se houver indicadores MUITO claros
        return hasExplicitKeyword || hasVerbNoun || hasFileExtension || hasLanguageWithIntent;
    }

    // ✅ NOVA FUNÇÃO: Detecta linguagem do arquivo
    detectLanguage(filename, code) {
        // Por extensão
        const ext = filename.split('.').pop()?.toLowerCase();
        const extMap = {
            'html': 'html',
            'css': 'css',
            'js': 'javascript',
            'py': 'python',
            'java': 'java',
            'php': 'php',
            'cpp': 'cpp',
            'c': 'c',
            'json': 'json',
            'xml': 'xml',
            'sql': 'sql'
        };

        if (extMap[ext]) {
            return extMap[ext];
        }

        // Por conteúdo
        const patterns = {
            'html': /<html|<head|<body|<div|<script|<!DOCTYPE/i,
            'css': /\{[^}]*[a-zA-Z-]+:\s*[^;}]+;|\@media|\@import/,
            'javascript': /function|const|let|var|=>|console\.|document\./,
            'python': /def |import |from |print\(|if __name__|class /,
            'java': /public class|public static void main|import java/,
            'php': /<\?php|\$[a-zA-Z]|echo |print /,
            'json': /^\s*[\{\[]/,
            'sql': /SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER/i
        };

        for (const [lang, pattern] of Object.entries(patterns)) {
            if (pattern.test(code)) {
                return lang;
            }
        }

        return 'text';
    }

    // ✅ NOVA FUNÇÃO: Gera nome do arquivo
    generateFilename(language, code, originalMessage) {
        // Tenta extrair nome da mensagem original
        const namePatterns = [
            /(?:criar|gerar|fazer)\s+(?:arquivo\s+)?([a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)/i,
            /arquivo\s+([a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)/i,
            /([a-zA-Z0-9_-]+\.(html|css|js|py|java|php|json|xml|sql))/i
        ];

        for (const pattern of namePatterns) {
            const match = originalMessage.match(pattern);
            if (match) {
                return match[1];
            }
        }

        // Nomes padrão por linguagem
        const defaults = {
            'html': 'index.html',
            'css': 'style.css',
            'javascript': 'script.js',
            'python': 'main.py',
            'java': 'Main.java',
            'php': 'index.php',
            'json': 'data.json',
            'xml': 'data.xml',
            'sql': 'query.sql'
        };

        // Nomes específicos por conteúdo
        if (language === 'html' && code.includes('<html')) {
            return 'index.html';
        }
        if (language === 'css' && originalMessage.includes('reset')) {
            return 'reset.css';
        }
        if (language === 'javascript' && code.includes('function main')) {
            return 'main.js';
        }

        return defaults[language] || `arquivo.${this.getExtension(language)}`;
    }

    // ✅ NOVA FUNÇÃO: Obtem extensão da linguagem
    getExtension(language) {
        const extensions = {
            'html': 'html',
            'css': 'css',
            'javascript': 'js',
            'python': 'py',
            'java': 'java',
            'php': 'php',
            'json': 'json',
            'xml': 'xml',
            'sql': 'sql',
            'cpp': 'cpp',
            'c': 'c'
        };

        return extensions[language] || 'txt';
    }

    // ✅ NOVA FUNÇÃO: Calcula tamanho do arquivo
    calculateSize(code) {
        const bytes = new Blob([code]).size;
        if (bytes < 1024) {
            return `${bytes} B`;
        } else if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(1)} KB`;
        } else {
            return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        }
    }

    // Funções existentes mantidas...
    async testConnection() {
        try {
            const result = await this.model.generateContent("Teste de conexão");
            const response = await result.response;
            return response.text() ? true : false;
        } catch (error) {
            logger.error('Erro no teste de conexão:', error);
            return false;
        }
    }
}

module.exports = new GeminiService();