class ChatApp {
    constructor() {
        this.socket = null;
        this.typingElement = null;
        this.streamingElement = null;
        this.currentStreamingMessage = null;
        this.isConnected = false;
        this.hasMessages = false;
        this.rateLimitCount = 0;
        this.lastRequestTime = 0;
        this.maxRequests = 10;
        this.isStreaming = false;
        this.codeBlockCounter = 0;
        this.streamBuffer = '';
        this.fileBuffer = null;
        
        this.init();
    }

    init() {
        console.log('🚀 Iniciando Chat AI...');
        
        this.initializeElements();
        this.initializeSocket();
        this.setupEventListeners();
        this.setupAutoResize();
        
        console.log('🎉 Chat AI inicializado!');
    }

    initializeElements() {
        this.messagesContainer = document.getElementById('messages');
        this.messageInput = document.getElementById('message-input');
        this.sendBtn = document.getElementById('send-btn');
        this.mainContainer = document.getElementById('main-container');

        console.log('🔍 Elementos encontrados:', {
            messagesContainer: !!this.messagesContainer,
            messageInput: !!this.messageInput,
            sendBtn: !!this.sendBtn,
            mainContainer: !!this.mainContainer
        });

        if (!this.messagesContainer || !this.messageInput || !this.sendBtn) {
            console.error('❌ Elementos não encontrados');
            return;
        }
    }

    initializeSocket() {
        this.socket = io();

        this.socket.on('connect', () => this.handleConnect());
        this.socket.on('disconnect', () => this.handleDisconnect());
        this.socket.on('chat message', (data) => this.handleChatMessage(data));
        this.socket.on('error', () => this.handleError());
        
        // ✅ NOVOS: Eventos para streaming
        this.socket.on('response_start', () => this.handleStreamStart());
        this.socket.on('response_stream', (data) => this.handleStreamChunk(data));
        this.socket.on('response_complete', (data) => this.handleStreamComplete(data));
        this.socket.on('response_error', (data) => this.handleStreamError(data));
    }

    setupEventListeners() {
        console.log('🔧 Configurando event listeners...');
        
        this.sendBtn.addEventListener('click', () => {
            console.log('🖱️ Botão clicado');
            this.sendMessage();
        });

        this.messageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                console.log('⌨️ Enter pressionado');
                e.preventDefault();
                this.sendMessage();
            }
        });

        this.messageInput.addEventListener('input', () => {
            this.adjustTextareaHeight();
            // Habilita/desabilita botão baseado no conteúdo
            const hasContent = this.messageInput.value.trim().length > 0;
            if (this.isConnected) {
                this.sendBtn.disabled = !hasContent;
            }
        });
    }

    setupAutoResize() {
        this.adjustTextareaHeight();
    }

    adjustTextareaHeight() {
        const textarea = this.messageInput;
        textarea.style.height = 'auto';
        textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
    }

    // ✅ STREAMING: Início da resposta
    handleStreamStart() {
        console.log('🌊 Iniciando streaming de resposta');
        this.hideTyping();
        this.isStreaming = true;
        this.streamBuffer = '';
        this.fileBuffer = null;
        
        this.currentStreamingMessage = this.createStreamingMessage();
        this.scrollToBottom();
    }

    // ✅ STREAMING: Recebe chunks da resposta
    handleStreamChunk(data) {
        if (!this.isStreaming || !this.currentStreamingMessage) return;
        
        const { chunk, type } = data;
        
        if (type === 'text') {
            this.streamBuffer += chunk;
            this.updateStreamingContent();
        } else if (type === 'file_data') {
            this.fileBuffer = chunk;
        }
    }

    // ✅ STREAMING: Finaliza a resposta
    handleStreamComplete(data) {
        console.log('✅ Streaming completo');
        this.isStreaming = false;
        
        if (this.currentStreamingMessage) {
            this.finalizeStreamingMessage(data);
            this.currentStreamingMessage = null;
        }
        
        this.setInputState(true);
        this.streamBuffer = '';
        this.fileBuffer = null;
        this.scrollToBottom();
    }

    // ✅ STREAMING: Erro no streaming
    handleStreamError(data) {
        console.error('❌ Erro no streaming:', data);
        this.isStreaming = false;
        
        if (this.currentStreamingMessage) {
            this.addErrorMessage('Erro ao processar resposta. Tente novamente.');
            this.currentStreamingMessage.remove();
            this.currentStreamingMessage = null;
        }
        
        this.setInputState(true);
    }

    // ✅ STREAMING: Cria elemento para streaming
    createStreamingMessage() {
        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot streaming';
        
        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';
        
        const streamingText = document.createElement('div');
        streamingText.className = 'streaming-text';
        
        const cursor = document.createElement('span');
        cursor.className = 'typing-cursor';
        cursor.textContent = '▋';
        
        messageContent.appendChild(streamingText);
        messageContent.appendChild(cursor);
        messageDiv.appendChild(messageContent);
        
        this.messagesContainer.appendChild(messageDiv);
        return messageDiv;
    }

    // ✅ STREAMING: Atualiza conteúdo em tempo real
    updateStreamingContent() {
        if (!this.currentStreamingMessage) return;
        
        const streamingText = this.currentStreamingMessage.querySelector('.streaming-text');
        if (streamingText) {
            streamingText.innerHTML = this.formatMessage(this.streamBuffer);
        }
        
        this.scrollToBottom();
    }

    // ✅ STREAMING: Finaliza mensagem
    finalizeStreamingMessage(data) {
        if (!this.currentStreamingMessage) return;
        
        const messageContent = this.currentStreamingMessage.querySelector('.message-content');
        
        // Remove cursor de digitação
        const cursor = this.currentStreamingMessage.querySelector('.typing-cursor');
        if (cursor) cursor.remove();
        
        // Remove classe de streaming
        this.currentStreamingMessage.classList.remove('streaming');
        
        // Se há arquivos, adiciona eles
        if (data && data.files && data.files.length > 0) {
            this.currentStreamingMessage.classList.add('code-response');
            
            const filesContainer = document.createElement('div');
            filesContainer.className = 'files-container';
            
            data.files.forEach(file => {
                const fileDiv = this.createFileElement(file);
                filesContainer.appendChild(fileDiv);
            });
            
            messageContent.appendChild(filesContainer);
            this.setupFileListeners(this.currentStreamingMessage);
        }
        
        // Adiciona botão de copiar se for resposta normal
        if (!data.files || data.files.length === 0) {
            const copyButton = this.createCopyButton(this.streamBuffer);
            messageContent.appendChild(copyButton);
        }
    }

    // ✅ FALLBACK: Mensagem tradicional (sem streaming)
    handleChatMessage(data) {
        console.log('📝 Mensagem recebida:', data);
        
        if (this.isStreaming) {
            this.handleStreamComplete(data);
            return;
        }

        this.hideTyping();
        
        if (data && typeof data.message === 'string') {
            // Verifica se é uma resposta com arquivos
            if (data.files && data.files.length > 0) {
                console.log('📁 Recebidos arquivos:', data.files);
                this.addCodeResponse(data.message, data.files, data.userMessage);
            } 
            // Verifica se é uma resposta de erro
            else if (data.isError || data.type === 'error_response') {
                console.log('❌ Erro recebido:', data.message);
                this.addErrorMessage(data.message);
            }
            // Resposta normal
            else {
                console.log('💬 Resposta normal:', data.type);
                const lastUserMessage = data.userMessage || this.getLastUserMessage();
                this.addMessage(data.message, 'bot', lastUserMessage);
            }
        }
        
        this.setInputState(true);
    }

    // ✅ ARQUIVO: Cria elemento de arquivo melhorado
    createFileElement(file) {
        const fileDiv = document.createElement('div');
        fileDiv.className = 'file-block';
        
        const icon = this.getFileIcon(file.language);
        
        fileDiv.innerHTML = `
            <div class="file-header">
                <div class="file-info">
                    <span class="file-icon">${icon}</span>
                    <span class="file-name">${file.filename}</span>
                    <span class="file-size">${file.size}</span>
                </div>
                <div class="file-actions">
                    <button class="action-btn preview-btn" title="Visualizar código">
                        <span class="icon">👁️</span>
                        <span class="text">Preview</span>
                    </button>
                    <button class="action-btn copy-btn" title="Copiar código">
                        <span class="icon">📋</span>
                        <span class="text">Copiar</span>
                    </button>
                    <button class="action-btn download-btn" title="Baixar arquivo">
                        <span class="icon">💾</span>
                        <span class="text">Download</span>
                    </button>
                </div>
            </div>
            <div class="file-content collapsed">
                <pre class="code-block language-${file.language}"><code>${this.escapeHtml(file.code)}</code></pre>
            </div>
        `;

        // Adiciona listeners para os botões
        const previewBtn = fileDiv.querySelector('.preview-btn');
        const copyBtn = fileDiv.querySelector('.copy-btn');
        const downloadBtn = fileDiv.querySelector('.download-btn');
        const fileContent = fileDiv.querySelector('.file-content');

        previewBtn.addEventListener('click', () => {
            fileContent.classList.toggle('collapsed');
            const icon = previewBtn.querySelector('.icon');
            const text = previewBtn.querySelector('.text');
            
            if (fileContent.classList.contains('collapsed')) {
                icon.textContent = '👁️';
                text.textContent = 'Preview';
            } else {
                icon.textContent = '🙈';
                text.textContent = 'Fechar';
            }
        });

        copyBtn.addEventListener('click', () => {
            this.copyToClipboard(file.code);
            this.showNotification('Código copiado!', 'success');
        });

        downloadBtn.addEventListener('click', () => {
            this.downloadFile(file.filename, file.code);
            this.showNotification(`Arquivo ${file.filename} baixado!`, 'success');
        });

        return fileDiv;
    }

    // ✅ ÍCONES: Retorna ícone baseado na linguagem
    getFileIcon(language) {
        const icons = {
            'html': '🌐',
            'css': '🎨',
            'javascript': '⚡',
            'python': '🐍',
            'java': '☕',
            'php': '🐘',
            'cpp': '⚙️',
            'c': '⚙️',
            'json': '📋',
            'xml': '📄',
            'sql': '🗃️',
            'text': '📝'
        };
        
        return icons[language.toLowerCase()] || '📄';
    }

    // ✅ RESPOSTA COM CÓDIGO: Interface melhorada
    addCodeResponse(message, files, userMessage = '') {
        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot code-response';
        
        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';
        
        // Adiciona a mensagem principal se existir
        if (message && message.trim()) {
            const textDiv = document.createElement('div');
            textDiv.className = 'response-text';
            textDiv.innerHTML = this.formatMessage(message);
            messageContent.appendChild(textDiv);
        }

        // Adiciona os arquivos
        if (files && files.length > 0) {
            const filesContainer = document.createElement('div');
            filesContainer.className = 'files-container';
            
            files.forEach(file => {
                const fileDiv = this.createFileElement(file);
                filesContainer.appendChild(fileDiv);
            });
            
            messageContent.appendChild(filesContainer);
        }

        messageDiv.appendChild(messageContent);
        this.messagesContainer.appendChild(messageDiv);
        
        this.scrollToBottom();
        return messageDiv;
    }

    // ✅ MENSAGEM NORMAL: Adiciona mensagem de texto
    addMessage(text, type, userMessage = '') {
        if (!text) return;

        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        let cleanText = type === 'bot' ? this.cleanBotMessage(text) : text;

        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        
        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';
        
        if (type === 'bot') {
            const formattedContainer = document.createElement('div');
            formattedContainer.className = 'formatted-content';
            
            const formattedText = this.formatMessage(cleanText);
            formattedContainer.innerHTML = formattedText;
            
            messageContent.appendChild(formattedContainer);
            
            const copyButton = this.createCopyButton(cleanText);
            messageContent.appendChild(copyButton);
            
        } else {
            messageContent.textContent = cleanText;
        }
        
        messageDiv.appendChild(messageContent);
        this.messagesContainer.appendChild(messageDiv);
        
        this.scrollToBottom();
        return messageDiv;
    }

    // ✅ ERRO: Adiciona mensagem de erro
    addErrorMessage(message) {
        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot error';
        
        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';
        
        const errorIcon = document.createElement('span');
        errorIcon.className = 'error-icon';
        errorIcon.textContent = '⚠️';
        
        const errorText = document.createElement('span');
        errorText.className = 'error-text';
        errorText.textContent = message;
        
        messageContent.appendChild(errorIcon);
        messageContent.appendChild(errorText);
        messageDiv.appendChild(messageContent);
        
        this.messagesContainer.appendChild(messageDiv);
        this.scrollToBottom();
        
        return messageDiv;
    }

    // ✅ UTILITÁRIOS: Funções auxiliares
    formatMessage(text) {
        // Formatação básica de markdown
        text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
        text = text.replace(/`(.*?)`/g, '<code>$1</code>');
        text = text.replace(/\n/g, '<br>');
        
        return text;
    }

    cleanBotMessage(text) {
        // Remove artefatos de formatação
        return text.replace(/^\*\*.*?\*\*:?\s*/g, '').trim();
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    createCopyButton(text) {
        const copyBtn = document.createElement('button');
        copyBtn.className = 'copy-button';
        copyBtn.innerHTML = '<span class="copy-icon">📋</span>';
        copyBtn.title = 'Copiar mensagem';
        
        copyBtn.addEventListener('click', () => {
            this.copyToClipboard(text);
            this.showNotification('Mensagem copiada!', 'success');
        });
        
        return copyBtn;
    }

    setupFileListeners(messageDiv) {
        // Já implementado nos createFileElement
    }

    // ✅ CLIPBOARD: Copia texto
    copyToClipboard(text) {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).catch(err => {
                console.error('Erro ao copiar:', err);
                this.fallbackCopyToClipboard(text);
            });
        } else {
            this.fallbackCopyToClipboard(text);
        }
    }

    fallbackCopyToClipboard(text) {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        
        try {
            document.execCommand('copy');
        } catch (err) {
            console.error('Erro ao copiar (fallback):', err);
        }
        
        document.body.removeChild(textArea);
    }

    // ✅ DOWNLOAD: Baixa arquivo
    downloadFile(filename, content) {
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        URL.revokeObjectURL(url);
    }

    // ✅ NOTIFICAÇÃO: Mostra notificação
    showNotification(message, type = 'info') {
        const existing = document.querySelector('.notification');
        if (existing) {
            existing.remove();
        }

        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 3000);
    }

    // ✅ INTERFACE: Funções de interface
    getLastUserMessage() {
        const userMessages = this.messagesContainer.querySelectorAll('.message.user');
        if (userMessages.length > 0) {
            const lastMessage = userMessages[userMessages.length - 1];
            return lastMessage.querySelector('.message-content').textContent;
        }
        return '';
    }

    showTyping() {
        if (this.typingElement) return;
        
        this.typingElement = document.createElement('div');
        this.typingElement.className = 'typing-indicator';
        
        this.typingElement.innerHTML = `
            <div class="typing-content">
                <div class="typing-dots">
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                </div>
                <span class="typing-text">Digitando...</span>
            </div>
        `;
        
        this.messagesContainer.appendChild(this.typingElement);
        this.scrollToBottom();
    }

    hideTyping() {
        if (this.typingElement) {
            this.typingElement.remove();
            this.typingElement = null;
        }
    }

    scrollToBottom() {
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    sendMessage() {
        const message = this.messageInput.value.trim();
        
        if (!message || !this.isConnected) {
            console.log('❌ Não é possível enviar:', { 
                hasMessage: !!message, 
                isConnected: this.isConnected 
            });
            return;
        }

        console.log('📤 Enviando mensagem:', message);
        this.addMessage(message, 'user');
        this.clearInput();
        this.setInputState(false);
        this.showTyping();
        
        // ✅ STREAMING: Solicita resposta com streaming
        this.socket.emit('chat message', { 
            message: message,
            streaming: true 
        });
    }

    setInputState(enabled) {
        this.messageInput.disabled = !enabled;
        this.sendBtn.disabled = !enabled;
        
        if (enabled) {
            this.messageInput.focus();
            // Reabilita controle baseado no conteúdo
            const hasContent = this.messageInput.value.trim().length > 0;
            this.sendBtn.disabled = !hasContent;
        }
        
        console.log('🔧 Estado do input:', { enabled, disabled: this.sendBtn.disabled });
    }

    clearInput() {
        this.messageInput.value = '';
        this.adjustTextareaHeight();
    }

    handleConnect() {
        console.log('🔗 Conectado ao servidor');
        this.isConnected = true;
        this.setInputState(true);
    }

    handleDisconnect() {
        console.log('❌ Desconectado do servidor');
        this.isConnected = false;
        this.setInputState(false);
    }

    handleError() {
        this.hideTyping();
        this.addMessage('Ops! Algo deu errado. Tente novamente.', 'bot');
        this.setInputState(true);
    }

    destroy() {
        if (this.socket) {
            this.socket.disconnect();
        }
    }
}

// Inicializa quando o DOM estiver pronto
document.addEventListener('DOMContentLoaded', () => {
    console.log('📄 DOM carregado, iniciando ChatApp...');
    const chatApp = new ChatApp();
    
    // Só expõe globalmente em desenvolvimento
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        window.chatApp = chatApp;
    }
    
    // Cleanup ao sair da página
    window.addEventListener('beforeunload', () => {
        chatApp.destroy();
    });
});
