const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
require('dotenv').config();
const geminiService = require('./services/geminiService');
const { logger, testApiConnection, logStartup } = require('./utils/logger');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

// Inicialização do servidor
const initializeServer = async () => {
    logStartup();
    
    // Testa a conexão com a API
    const apiStatus = await testApiConnection(geminiService);
    if (!apiStatus) {
        logger.error('❌ Sistema iniciado com alertas - API não está respondendo corretamente');
    }

    // Configuração para servir arquivos estáticos
    app.use(express.static('public'));

    // Rota principal
    app.get('/', (req, res) => {
        res.sendFile(__dirname + '/public/index.html');
    });

    // Lógica do chat
    io.on('connection', (socket) => {
        logger.info('👤 Novo usuário conectado', { socketId: socket.id });

        socket.on('chat message', async (msg) => {
            try {
                logger.info('📨 Mensagem recebida', { 
                    socketId: socket.id,
                    message: msg
                });
                
                const resposta = await geminiService.processMessage(msg);
                
                io.emit('chat message', {
                    user: 'Bot',
                    message: resposta
                });
                
                logger.info('📤 Resposta enviada', { 
                    socketId: socket.id,
                    responseLength: resposta.length
                });
            } catch (error) {
                logger.error('🔴 Erro ao processar mensagem', {
                    socketId: socket.id,
                    error: error.message
                });
                socket.emit('error', 'Desculpe, ocorreu um erro ao processar sua mensagem.');
            }
        });

        socket.on('disconnect', () => {
            logger.info('👋 Usuário desconectado', { socketId: socket.id });
        });
    });

    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
        logger.info(`🌐 Servidor rodando em http://localhost:${PORT}`);
    });
};

// Inicializa o servidor
initializeServer().catch(error => {
    logger.error('🔴 Erro fatal na inicialização', {
        error: error.message,
        stack: error.stack
    });
    process.exit(1);
});

// Tratamento de erros não capturados
process.on('uncaughtException', (error) => {
    logger.error('💥 Erro não capturado', {
        error: error.message,
        stack: error.stack
    });
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('⚠️ Promessa não tratada rejeitada', {
        reason: reason,
        promise: promise
    });
});
