const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const path = require('path');
const fs = require('fs');
const net = require('net');
require('dotenv').config();
const geminiService = require('./services/geminiService');
const { logger, testApiConnection, logStartup } = require('./utils/logger');
const os = require('os');

// ✅ NOVA FUNÇÃO: Verifica se uma porta está disponível
function isPortAvailable(port) {
    return new Promise((resolve) => {
        const server = net.createServer();
        
        server.once('error', (err) => {
            if (err.code === 'EADDRINUSE') {
                resolve(false);
            } else {
                resolve(false);
            }
        });
        
        server.once('listening', () => {
            server.close(() => {
                resolve(true);
            });
        });
        
        server.listen(port, '0.0.0.0');
    });
}

// ✅ NOVA FUNÇÃO: Encontra uma porta disponível
async function findAvailablePort(startPort = 3000) {
    const preferredPorts = [3000, 3001, 3002, 8000, 8080, 8888, 5000, 4000, 9000];
    
    // Tenta primeiro as portas preferidas
    for (const port of preferredPorts) {
        const available = await isPortAvailable(port);
        if (available) {
            return port;
        }
    }
    
    // Se nenhuma porta preferida estiver disponível, procura sequencialmente
    for (let i = 0; i < 20; i++) {
        const port = startPort + 10 + i;
        const available = await isPortAvailable(port);
        if (available) {
            return port;
        }
    }
    
    // Se nada funcionar, tenta uma porta aleatória alta
    const randomPort = Math.floor(Math.random() * (65535 - 49152) + 49152);
    return randomPort;
}

// ✅ NOVA FUNÇÃO: Cleanup para encerramento gracioso
function setupGracefulShutdown(server, io) {
    const cleanup = () => {
        console.log('\n🛑 Encerrando servidor...');
        
        // Salva estatísticas finais
        const totalSessions = Object.keys(chatHistories).length;
        console.log(`💾 ${totalSessions} históricos de chat em memória`);
        
        // Fecha conexões WebSocket
        if (io) {
            io.close(() => {
                console.log('🔌 Conexões WebSocket fechadas');
            });
        }
        
        // Fecha servidor HTTP
        if (server) {
            server.close(() => {
                console.log('🌐 Servidor HTTP fechado');
                process.exit(0);
            });
        } else {
            process.exit(0);
        }
    };
    
    // Captura sinais de encerramento
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    process.on('SIGQUIT', cleanup);
    
    // Captura erros não tratados
    process.on('uncaughtException', (error) => {
        console.error('💥 Erro não capturado:', error);
        console.error('Stack trace:', error.stack);
        cleanup();
    });
    
    process.on('unhandledRejection', (reason, promise) => {
        console.error('💥 Promise rejeitada não tratada:', reason);
        cleanup();
    });
}

function getLocalIPs(port) {
    const interfaces = os.networkInterfaces();
    const ips = [];
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                ips.push(`http://${iface.address}:${port}`);
            }
        }
    }
    return ips;
}

// ✅ Função para detectar solicitações de código (movida para cima)
function detectCodeRequest(message) {
    const codeKeywords = [
        'criar arquivo', 'gerar arquivo', 'fazer arquivo',
        'criar código', 'gerar código', 'escrever código',
        'criar script', 'criar programa', 'criar função',
        'criar classe', 'criar componente',
        'html', 'css', 'javascript', 'python', 'java',
        'index.html', 'style.css', 'script.js', 'main.py',
        'programar', 'codificar', 'desenvolver',
        'implementar', 'build', 'construir',
        'fazer um', 'escrever um', 'montar um',
        'desenvolver um', 'criar um site', 'fazer uma página'
    ];
    
    const lowerMessage = message.toLowerCase();
    return codeKeywords.some(keyword => lowerMessage.includes(keyword));
}

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

const chatHistories = {};

// Middleware para logs de requisições
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
    next();
});

// Configuração para servir arquivos estáticos
const publicPath = path.join(__dirname, '../public');
console.log('Pasta pública:', publicPath);

// Verifica se a pasta public existe
if (!fs.existsSync(publicPath)) {
    console.error('❌ Pasta public não encontrada:', publicPath);
    process.exit(1);
}

app.use(express.static(publicPath));

// Rota principal
app.get('/', (req, res) => {
    const filePath = path.join(publicPath, 'index.html');
    console.log('Tentando servir arquivo:', filePath);
    
    // Verifica se o arquivo existe
    if (!fs.existsSync(filePath)) {
        console.error('❌ Arquivo index.html não encontrado:', filePath);
        return res.status(404).send('Arquivo index.html não encontrado');
    }
    
    // Lê o arquivo para verificar o conteúdo
    const fileContent = fs.readFileSync(filePath, 'utf8');
    console.log('Tamanho do arquivo:', fileContent.length, 'caracteres');
    
    res.sendFile(filePath, (err) => {
        if (err) {
            console.error('❌ Erro ao servir arquivo:', err);
            res.status(500).send('Erro interno do servidor');
        } else {
            console.log('✅ Arquivo enviado com sucesso');
        }
    });
});

// Rota de teste
app.get('/test', (req, res) => {
    res.send(`
        <html>
        <head><title>Teste do Servidor</title></head>
        <body>
            <h1>Servidor funcionando!</h1>
            <p>Hora atual: ${new Date().toISOString()}</p>
            <p><a href="/">Ir para o chat</a></p>
        </body>
        </html>
    `);
});

// ✅ STREAMING: Função para processar mensagens com streaming
async function processStreamingMessage(socket, message, clientIp, isCodeRequest) {
    try {
        // Inicia o streaming
        socket.emit('response_start');
        
        // Simula delay inicial
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Processa a mensagem
        const resposta = await geminiService.processMessage(message);
        
        let finalMessage, responseType, files = [];
        
        if (typeof resposta === 'object' && resposta.type) {
            finalMessage = resposta.message;
            responseType = resposta.type;
            files = resposta.files || [];
        } else {
            finalMessage = typeof resposta === 'string' ? resposta : String(resposta);
            responseType = 'text_response';
        }

        // ✅ Simula streaming da resposta palavra por palavra
        const words = finalMessage.split(' ');
        let streamedText = '';
        
        for (let i = 0; i < words.length; i++) {
            const word = words[i];
            streamedText += (i === 0 ? '' : ' ') + word;
            
            // Envia chunk do texto
            socket.emit('response_stream', {
                chunk: word + (i < words.length - 1 ? ' ' : ''),
                type: 'text',
                progress: (i + 1) / words.length
            });
            
            // Simula delay entre palavras (mais rápido para palavras pequenas)
            const delay = word.length > 3 ? 80 : 50;
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        // Adiciona resposta do bot ao histórico
        chatHistories[clientIp].push({ 
            from: 'bot', 
            message: finalMessage,
            type: responseType,
            files: files,
            timestamp: new Date().toISOString()
        });

        // ✅ Finaliza o streaming com dados completos
        socket.emit('response_complete', {
            message: finalMessage,
            type: responseType,
            files: files,
            isCodeResponse: responseType === 'code_response' || files.length > 0,
            isError: responseType === 'error_response',
            timestamp: new Date().toISOString()
        });
        
        console.log(`🌊 Streaming concluído para: ${clientIp}`);
        
    } catch (error) {
        console.error('❌ Erro no streaming:', error);
        
        socket.emit('response_error', {
            message: 'Erro ao processar resposta. Tente novamente.',
            timestamp: new Date().toISOString()
        });
    }
}

// Inicialização do servidor
const initializeServer = async () => {
    try {
        logStartup();
        console.log('🚀 Iniciando servidor...');
        
        // Verifica arquivos essenciais
        const indexPath = path.join(publicPath, 'index.html');
        const stylePath = path.join(publicPath, 'style.css');
        const scriptPath = path.join(publicPath, 'script.js');
        
        console.log('📁 Verificando arquivos...');
        console.log('Index.html existe:', fs.existsSync(indexPath));
        console.log('Style.css existe:', fs.existsSync(stylePath));
        console.log('Script.js existe:', fs.existsSync(scriptPath));
        
        // Testa a conexão com a API
        console.log('🔄 Testando conexão com API...');
        const apiStatus = await testApiConnection(geminiService);
        if (!apiStatus) {
            logger.error('❌ Sistema iniciado com alertas - API não está respondendo corretamente');
        } else {
            console.log('✅ API funcionando corretamente');
        }

        // Configuração do Socket.IO
        io.on('connection', (socket) => {
            const clientIp = socket.handshake.address;
            const connectTime = Date.now();
            console.log('🔌 Cliente conectado:', clientIp);

            // Carrega histórico
            if (chatHistories[clientIp]) {
                console.log('📂 Carregando histórico existente para:', clientIp);
                socket.emit('chat history', chatHistories[clientIp]);
            } else {
                console.log('📝 Iniciando novo histórico para:', clientIp);
                chatHistories[clientIp] = [];
            }

            // Teste de conexão
            socket.emit('ping');
            socket.on('pong', () => {
                console.log('🏓 Ping/Pong OK para:', clientIp);
            });

            socket.on('chat message', async (data) => {
                try {
                    console.log('📨 Mensagem recebida de', clientIp, ':', data.message);
                    const { message, streaming = false } = data;

                    // Adiciona mensagem do usuário ao histórico
                    chatHistories[clientIp].push({ 
                        from: 'user', 
                        message: message,
                        timestamp: new Date().toISOString() 
                    });

                    // ✅ Detecta solicitação de código
                    const isCodeRequest = detectCodeRequest(message);
                    if (isCodeRequest) {
                        console.log('💻 Solicitação de código detectada');
                    }

                    // ✅ STREAMING: Processa com streaming se solicitado
                    if (streaming) {
                        console.log('🌊 Processando com streaming ativado');
                        await processStreamingMessage(socket, message, clientIp, isCodeRequest);
                    } else {
                        // Processa mensagem tradicional
                        const resposta = await geminiService.processMessage(message);
                        
                        // ✅ Verifica se a resposta é um objeto com tipo
                        let finalMessage, responseType, files = [];
                        
                        if (typeof resposta === 'object' && resposta.type) {
                            finalMessage = resposta.message;
                            responseType = resposta.type;
                            files = resposta.files || [];
                            
                            console.log(`🤖 Resposta (${responseType}):`, finalMessage.substring(0, 50) + '...');
                            if (files.length > 0) {
                                console.log(`📁 Arquivos gerados: ${files.length}`);
                            }
                        } else {
                            // Fallback para compatibilidade
                            finalMessage = typeof resposta === 'string' ? resposta : String(resposta);
                            responseType = 'text_response';
                            console.log('🤖 Resposta gerada:', finalMessage.substring(0, 50) + '...');
                        }

                        // Adiciona resposta do bot ao histórico
                        chatHistories[clientIp].push({ 
                            from: 'bot', 
                            message: finalMessage,
                            type: responseType,
                            files: files,
                            timestamp: new Date().toISOString()
                        });

                        // ✅ Envia resposta com metadados completos
                        socket.emit('chat message', { 
                            message: finalMessage,
                            type: responseType,
                            files: files,
                            isCodeResponse: responseType === 'code_response' || files.length > 0,
                            isError: responseType === 'error_response',
                            userMessage: message,
                            timestamp: new Date().toISOString()
                        });
                    }
                } catch (error) {
                    console.error('❌ Erro ao processar mensagem:', error);
                    
                    // ✅ Resposta de erro mais amigável
                    socket.emit('chat message', {
                        message: 'Desculpe, houve um erro ao processar sua mensagem. Por favor, tente novamente.',
                        isError: true,
                        timestamp: new Date().toISOString()
                    });
                }
            });

            // ✅ Novo evento para detectar requisições de arquivo específicas
            socket.on('request file generation', async (data) => {
                try {
                    console.log('📄 Requisição de geração de arquivo:', data);
                    
                    const { fileType, description, filename } = data;
                    
                    // Monta prompt específico para geração de arquivo
                    const prompt = `Gere um arquivo ${fileType} ${description ? 'que ' + description : ''}. 
                                  ${filename ? `Nome do arquivo: ${filename}` : ''} 
                                  Retorne apenas o código do arquivo, sem explicações extras.`;
                    
                    const codigo = await geminiService.processMessage(prompt);
                    
                    socket.emit('file generated', {
                        code: codigo,
                        filename: filename || `arquivo.${fileType}`,
                        language: fileType,
                        timestamp: new Date().toISOString()
                    });
                    
                } catch (error) {
                    console.error('❌ Erro ao gerar arquivo:', error);
                    socket.emit('file generation error', {
                        message: 'Erro ao gerar arquivo. Tente novamente.',
                        timestamp: new Date().toISOString()
                    });
                }
            });

            socket.on('disconnect', () => {
                const sessionDuration = (Date.now() - connectTime) / 1000;
                console.log(`👋 Cliente desconectado: ${clientIp} (${sessionDuration.toFixed(1)}s de sessão)`);
                
                // ✅ Log estatísticas da sessão
                if (chatHistories[clientIp]) {
                    const messageCount = chatHistories[clientIp].length;
                    console.log(`📊 Estatísticas da sessão: ${messageCount} mensagens trocadas`);
                }
            });

            // ✅ Tratamento de erros do socket
            socket.on('error', (error) => {
                console.error('❌ Erro no socket:', error);
            });
        });

        // ✅ ATUALIZADO: Encontra porta disponível automaticamente
        const preferredPort = process.env.PORT || 3000;
        let PORT;
        
        try {
            PORT = await findAvailablePort(parseInt(preferredPort));
            
            if (PORT !== parseInt(preferredPort)) {
                console.log(`⚠️ Porta ${preferredPort} ocupada, usando porta ${PORT}`);
            }
        } catch (error) {
            console.error('❌ Erro ao encontrar porta disponível:', error);
            PORT = 3001; // Fallback
        }

        server.listen(PORT, '0.0.0.0', () => {
            console.log('🌐 Servidor rodando em:');
            console.log(`   - http://localhost:${PORT} (localhost)`);
            
            const localIPs = getLocalIPs(PORT);
            if (localIPs.length > 0) {
                localIPs.forEach(ip => console.log(`   - ${ip} (acesso via rede)`));
            } else {
                console.log('   - Nenhum IP de rede local detectado');
            }
            
            console.log('✅ Servidor iniciado com sucesso!');
            console.log('💡 Dica: Use Ctrl+C para parar o servidor');
        });

        // ✅ NOVO: Setup de encerramento gracioso
        setupGracefulShutdown(server, io);

    } catch (error) {
        console.error('💥 Erro na inicialização:', error);
        console.error('Stack trace:', error.stack);
        process.exit(1);
    }
};

// Inicia o servidor
initializeServer().catch(error => {
    console.error('🔴 Erro fatal na inicialização:', error);
    process.exit(1);
});

// ✅ Log de uso de memória (opcional, para debug)
if (process.env.DEBUG_MEMORY === 'true') {
    setInterval(() => {
        const used = process.memoryUsage();
        console.log('🔍 Uso de memória:');
        for (let key in used) {
            console.log(`   ${key}: ${Math.round(used[key] / 1024 / 1024 * 100) / 100} MB`);
        }
    }, 30000); // A cada 30 segundos
}
