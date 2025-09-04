const { GoogleGenerativeAI } = require('@google/generative-ai');
const { logger } = require('../utils/logger');

class GeminiService {
    constructor() {
        if (!process.env.GEMINI_API_KEY) {
            logger.error('❌ GEMINI_API_KEY não encontrada nas variáveis de ambiente');
            throw new Error('GEMINI_API_KEY não encontrada nas variáveis de ambiente');
        }
        
        try {
            this.genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
            this.model = this.genAI.getGenerativeModel({ 
                model: "gemini-2.0-flash",
                apiVersion: "v1beta",
                generationConfig: {
                    temperature: 0.9,
                    topP: 1,
                    topK: 1,
                    maxOutputTokens: 8192, // Aumentado para o máximo
                },
            });
            this.contextWindow = [];
            this.maxContextLength = 32; // Aumentado para suportar mais interações
            this.maxInputLength = 30720; // Aproximadamente 30KB de texto
            logger.info('✨ Serviço Gemini inicializado com sucesso', {
                maxContext: this.maxContextLength,
                maxInput: this.maxInputLength,
                maxTokens: 8192
            });
        } catch (error) {
            logger.error('❌ Erro ao inicializar Gemini API', {
                error: error.message,
                stack: error.stack
            });
            throw error;
        }
    }

    async testConnection() {
        try {
            const testMessage = "Teste de conexão: Por favor, responda 'OK' se estiver funcionando.";
            const result = await this.model.generateContent(testMessage);
            const response = await result.response;
            const text = response.text();
            
            logger.info('✅ Teste de conexão bem sucedido', {
                response: text.substring(0, 100)
            });
            return true;
        } catch (error) {
            logger.error('❌ Falha no teste de conexão', {
                error: error.message
            });
            return false;
        }
    }

    // Validação de entrada
    validateInput(message) {
        if (!message || typeof message !== 'string') {
            throw new Error('Mensagem inválida: deve ser uma string não vazia');
        }

        if (message.length > this.maxInputLength) {
            throw new Error(`Mensagem muito longa. Limite: ${this.maxInputLength} caracteres`);
        }

        if (message.trim().length === 0) {
            throw new Error('Mensagem não pode ser vazia ou conter apenas espaços');
        }

        return message.trim();
    }

    // Gerenciamento de contexto
    updateContext(role, content) {
        this.contextWindow.push({ role, content });
        
        // Mantém apenas as últimas N interações
        if (this.contextWindow.length > this.maxContextLength) {
            this.contextWindow.shift();
        }

        logger.debug('🔄 Contexto atualizado', {
            contextSize: this.contextWindow.length,
            lastMessage: content.substring(0, 50) + '...'
        });
    }

    // Construir prompt com contexto
    buildPrompt(message) {
        const contextMessages = this.contextWindow.map(ctx => 
            `${ctx.role}: ${ctx.content}`
        ).join('\n');

        return `
${contextMessages}
User: ${message}
Assistant: `;
    }

    async processMessage(message) {
        try {
            const validatedMessage = this.validateInput(message);
            
            logger.info('🔄 Processando mensagem', { 
                messageLength: validatedMessage.length,
                contextSize: this.contextWindow.length
            });

            const promptWithContext = this.buildPrompt(validatedMessage);

            // Formato correto para a API v1beta
            const result = await this.model.generateContent({
                contents: [
                    {
                        parts: [
                            { text: promptWithContext }
                        ]
                    }
                ]
            });

            const response = await result.response;
            const text = response.text();

            this.updateContext('user', validatedMessage);
            this.updateContext('assistant', text);

            logger.info('✅ Mensagem processada com sucesso', {
                responseLength: text.length,
                totalContext: this.contextWindow.length
            });

            return text;
        } catch (error) {
            logger.error('❌ Erro ao processar mensagem', {
                error: error.message,
                stack: error.stack
            });
            throw error;
        }
    }

    // Método para limpar contexto
    clearContext() {
        this.contextWindow = [];
        logger.info('🧹 Contexto limpo com sucesso');
    }

    // Método para obter estatísticas do contexto
    getContextStats() {
        return {
            totalMessages: this.contextWindow.length,
            contextSize: JSON.stringify(this.contextWindow).length,
            messagesByRole: this.contextWindow.reduce((acc, ctx) => {
                acc[ctx.role] = (acc[ctx.role] || 0) + 1;
                return acc;
            }, {})
        };
    }
}

module.exports = new GeminiService();