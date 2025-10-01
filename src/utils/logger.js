const winston = require('winston');
const { format } = winston;

// Cores personalizadas para diferentes níveis de log
const customColors = {
    error: 'red',
    warn: 'yellow',
    info: 'cyan',
    debug: 'green'
};

// Formato personalizado para logs mais bonitos
const prettyJson = format.printf(({ level, message, timestamp, ...metadata }) => {
    const metadataString = Object.keys(metadata).length 
        ? `\n${JSON.stringify(metadata, null, 2)}` 
        : '';

    return `🕒 ${timestamp} | ${level.padEnd(7)} | ${message}${metadataString}`;
});

// Configuração do logger
const logger = winston.createLogger({
    level: 'debug',
    format: format.combine(
        format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        format.metadata({ fillExcept: ['message', 'level', 'timestamp'] })
    ),
    transports: [
        // Log de erros
        new winston.transports.File({ 
            filename: 'logs/error.log', 
            level: 'error',
            format: format.combine(
                format.json()
            )
        }),
        // Log completo
        new winston.transports.File({ 
            filename: 'logs/combined.log',
            format: format.combine(
                format.json()
            )
        }),
        // Console colorido e formatado
        new winston.transports.Console({
            format: format.combine(
                format.colorize({ colors: customColors }),
                prettyJson
            )
        })
    ]
});

// Função para testar a conexão com a API
const testApiConnection = async (geminiService) => {
    try {
        logger.info('🚀 Iniciando teste de conexão com a API Gemini...');
        
        const testResponse = await geminiService.processMessage('Olá, pode me confirmar se está funcionando?');
        
        if (testResponse) {
            // ✅ Corrigido: testResponse agora é um objeto com estrutura
            const responseText = typeof testResponse === 'object' && testResponse.message 
                ? testResponse.message 
                : String(testResponse);
                
            logger.info('✅ API Gemini conectada e respondendo corretamente!', {
                testResponse: responseText.substring(0, 100) // Mostra apenas os primeiros 100 caracteres
            });
            return true;
        }
    } catch (error) {
        logger.error('❌ Falha ao conectar com a API Gemini', {
            error: error.message,
            stack: error.stack
        });
        return false;
    }
};

// Função para log de inicialização
const logStartup = () => {
    logger.info('🤖 Sistema inicializado');
    logger.info('📝 Logs sendo gravados em:');
    logger.info('   - logs/error.log (erros)');
    logger.info('   - logs/combined.log (todos os logs)');
};

module.exports = {
    logger,
    testApiConnection,
    logStartup
};