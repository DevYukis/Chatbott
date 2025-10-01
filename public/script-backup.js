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
        
        // Sistema de histórico
        this.chatSessions = [];
        this.currentChatId = null;
        this.sidebarCollapsed = false;
        
        this.init();
    }

    init() {
        console.log('🚀 Iniciando Chat AI...');
        
        this.initializeElements();
        this.initializeSocket();
        this.setupEventListeners();
        this.setupAutoResize();
        this.initializeUI();
        
        console.log('🎉 Chat AI inicializado!');
    }

    initializeUI() {
        // Carrega histórico de chats do localStorage
        this.loadChatSessionsFromStorage();
        
        // Garante que inicia no modo simples
        const appLayout = document.getElementById('app-layout');
        if (appLayout) {
            appLayout.classList.add('simple-mode');
        }
        
            this.currentChatId = this.generateChatId();
        }
        
        console.log('� Interface inicializada no modo simples');
    }

    initializeElements() {
        this.messagesContainer = document.getElementById('messages');
        this.messageInput = document.getElementById('message-input');
        this.sendBtn = document.getElementById('send-btn');
        this.mainContainer = document.getElementById('main-container');
        
        // Elementos do sistema de histórico
        this.sidebar = document.getElementById('sidebar');
        this.chatHistory = document.getElementById('chat-history');
        this.newChatBtn = document.getElementById('new-chat-btn');
        this.sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
        this.toggleSidebarBtn = document.getElementById('toggle-sidebar');

        console.log('🔍 Elementos encontrados:', {
            messagesContainer: !!this.messagesContainer,
            messageInput: !!this.messageInput,
            sendBtn: !!this.sendBtn,
            mainContainer: !!this.mainContainer,
            sidebar: !!this.sidebar,
            chatHistory: !!this.chatHistory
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
        
        if (!this.sendBtn || !this.messageInput) {
            console.error('❌ Elementos não encontrados para event listeners');
            return;
        }
        
        // Event listener do botão enviar
        this.sendBtn.addEventListener('click', (e) => {
            e.preventDefault();
            console.log('🖱️ Botão clicado');
            this.sendMessage();
        });

        // Event listener do Enter
        this.messageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                console.log('⌨️ Enter pressionado');
                e.preventDefault();
                this.sendMessage();
            }
        });

        // Event listener do input
        this.messageInput.addEventListener('input', () => {
            this.adjustTextareaHeight();
            // Habilita/desabilita botão baseado no conteúdo
            const hasContent = this.messageInput.value.trim().length > 0;
            if (this.isConnected) {
                this.sendBtn.disabled = !hasContent;
            }
        });

        // Event listeners do sistema de histórico
        if (this.newChatBtn) {
            this.newChatBtn.addEventListener('click', () => this.createNewChat());
        }

        if (this.sidebarToggleBtn) {
            this.sidebarToggleBtn.addEventListener('click', () => this.toggleSidebar());
        }

        if (this.toggleSidebarBtn) {
            this.toggleSidebarBtn.addEventListener('click', () => this.toggleSidebar());
        }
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
        
        // Salva o chat automaticamente após resposta completa
        if (this.hasMessages && this.currentChatId) {
            setTimeout(() => {
                this.saveChatSession();
                this.updateChatHistory();
            }, 500);
        }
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
        
        // Scroll agressivo e contínuo durante streaming
        this.scrollToBottomImmediate();
        
        // Múltiplos scrolls para garantir acompanhamento
        requestAnimationFrame(() => {
            this.scrollToBottomImmediate();
        });
        
        setTimeout(() => {
            this.scrollToBottomImmediate();
        }, 10);
        
        setTimeout(() => {
            this.scrollToBottomImmediate();
        }, 100);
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

    // ✅ ARQUIVO: Cria elemento de arquivo melhorado estilo ChatGPT
    createFileElement(file) {
        const fileDiv = document.createElement('div');
        fileDiv.className = 'file-preview';
        
        const icon = this.getFileIcon(file.language);
        const fileSize = this.formatFileSize(file.code.length);
        
        fileDiv.innerHTML = `
            <div class="file-preview-header">
                <div class="file-icon-container">
                    <div class="file-type-icon">${icon}</div>
                </div>
                <div class="file-info">
                    <div class="file-name">${file.filename}</div>
                    <div class="file-meta">${file.language.toUpperCase()} • ${fileSize}</div>
                </div>
                <div class="file-actions">
                    <button class="file-action-btn view-btn" title="Visualizar código">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                            <circle cx="12" cy="12" r="3"/>
                        </svg>
                    </button>
                    <button class="file-action-btn copy-btn" title="Copiar código">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                        </svg>
                    </button>
                    <button class="file-action-btn download-btn" title="Baixar arquivo">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7,10 12,15 17,10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                        </svg>
                    </button>
                </div>
            </div>
            <div class="file-content-container collapsed">
                <div class="code-preview">
                    <div class="code-header">
                        <div class="code-language">${file.language}</div>
                        <div class="code-actions">
                            <button class="code-copy-btn">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                                </svg>
                                Copiar
                            </button>
                        </div>
                    </div>
                    <pre class="code-content"><code class="language-${file.language}">${this.escapeHtml(file.code)}</code></pre>
                </div>
            </div>
        `;

        // Event listeners com design melhorado
        const viewBtn = fileDiv.querySelector('.view-btn');
        const copyBtn = fileDiv.querySelector('.copy-btn');
        const downloadBtn = fileDiv.querySelector('.download-btn');
        const contentContainer = fileDiv.querySelector('.file-content-container');
        const codeCopyBtn = fileDiv.querySelector('.code-copy-btn');

        // Toggle preview com animação suave
        viewBtn.addEventListener('click', () => {
            const isCollapsed = contentContainer.classList.contains('collapsed');
            
            if (isCollapsed) {
                contentContainer.classList.remove('collapsed');
                viewBtn.classList.add('active');
                viewBtn.title = 'Fechar visualização';
            } else {
                contentContainer.classList.add('collapsed');
                viewBtn.classList.remove('active');
                viewBtn.title = 'Visualizar código';
            }
        });

        // Copiar código
        const copyCode = () => {
            this.copyToClipboard(file.code);
            this.showNotification('Código copiado!', 'success');
            
            // Feedback visual
            codeCopyBtn.innerHTML = `
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="20,6 9,17 4,12"/>
                </svg>
                Copiado!
            `;
            
            setTimeout(() => {
                codeCopyBtn.innerHTML = `
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2 2v1"/>
                    </svg>
                    Copiar
                `;
            }, 2000);
        };

        copyBtn.addEventListener('click', copyCode);
        codeCopyBtn.addEventListener('click', copyCode);

        // Download arquivo
        downloadBtn.addEventListener('click', () => {
            this.downloadFile(file.filename, file.code);
            this.showNotification(`${file.filename} baixado!`, 'success');
        });

        return fileDiv;
    }

    // ✅ UTILITÁRIO: Formatar tamanho do arquivo
    formatFileSize(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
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

    // ✅ RESPOSTA COM CÓDIGO: Interface melhorada estilo ChatGPT
    addCodeResponse(message, files, userMessage = '') {
        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot code-response';
        
        // Avatar do bot
        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.innerHTML = `
            <div class="avatar-circle">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                    <path d="M2 17l10 5 10-5"/>
                    <path d="M2 12l10 5 10-5"/>
                </svg>
            </div>
        `;
        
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

        messageDiv.appendChild(avatar);
        messageDiv.appendChild(messageContent);
        this.messagesContainer.appendChild(messageDiv);
        
        this.scrollToBottom();
        return messageDiv;
    }

    // ✅ MENSAGEM NORMAL: Adiciona mensagem de texto estilo ChatGPT
    addMessage(text, type, userMessage = '') {
        if (!text) return;

        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        let cleanText = type === 'bot' ? this.cleanBotMessage(text) : text;

        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        
        // Adiciona avatar para mensagens do bot
        if (type === 'bot') {
            const avatar = document.createElement('div');
            avatar.className = 'message-avatar';
            avatar.innerHTML = `
                <div class="avatar-circle">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                        <path d="M2 17l10 5 10-5"/>
                        <path d="M2 12l10 5 10-5"/>
                    </svg>
                </div>
            `;
            messageDiv.appendChild(avatar);
        }
        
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

    // ✅ ERRO: Adiciona mensagem de erro estilo ChatGPT
    addErrorMessage(message) {
        if (!this.hasMessages) {
            this.hasMessages = true;
            this.mainContainer.classList.add('has-messages');
        }

        const messageDiv = document.createElement('div');
        messageDiv.className = 'message bot error';
        
        // Avatar do bot para erros
        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.innerHTML = `
            <div class="avatar-circle error">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="15" y1="9" x2="9" y2="15"/>
                    <line x1="9" y1="9" x2="15" y2="15"/>
                </svg>
            </div>
        `;
        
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
        messageDiv.appendChild(avatar);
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

    showTyping(type = 'thinking') {
        if (this.typingElement) return;
        
        this.typingElement = document.createElement('div');
        this.typingElement.className = 'message bot typing-message';
        
        // Avatar do bot
        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        avatar.innerHTML = `
            <div class="avatar-circle ${type}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                    <path d="M2 17l10 5 10-5"/>
                    <path d="M2 12l10 5 10-5"/>
                </svg>
            </div>
        `;
        
        // Container do conteúdo
        const content = document.createElement('div');
        content.className = 'message-content typing-content';
        
        // Texto baseado no tipo de ação
        const texts = {
            thinking: 'Pensando',
            coding: 'Criando código',
            generating: 'Gerando arquivo',
            processing: 'Processando'
        };
        
        // Indicador de pensamento mais elegante
        const typingIndicator = document.createElement('div');
        typingIndicator.className = `typing-indicator-modern ${type}`;
        typingIndicator.innerHTML = `
            <span class="typing-text">${texts[type] || texts.thinking}</span>
            <div class="typing-dots-subtle">
                <span class="dot">.</span>
                <span class="dot">.</span>
                <span class="dot">.</span>
            </div>
        `;
        
        content.appendChild(typingIndicator);
        this.typingElement.appendChild(avatar);
        this.typingElement.appendChild(content);
        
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
        // Força o scroll suave e imediato
        requestAnimationFrame(() => {
            this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
            
            // Garante que chegou no final mesmo com conteúdo dinâmico
            setTimeout(() => {
                this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
            }, 10);
        });
    }

    scrollToBottomImmediate() {
        // Scroll imediato e forçado para streaming
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        
        // Força scroll adicional
        setTimeout(() => {
            this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        }, 1);
        
        // Garante scroll final
        requestAnimationFrame(() => {
            this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        });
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

        // Cria novo chat se necessário
        if (!this.currentChatId) {
            this.currentChatId = this.generateChatId();
        }

        // Transição suave para o modo chat na primeira mensagem
        if (!this.hasMessages) {
            this.transitionToChatMode();
        }

        console.log('📤 Enviando mensagem:', message);
        this.addMessage(message, 'user');
        this.clearInput();
        this.setInputState(false);
        
        // Detecta o tipo de solicitação para mostrar indicador apropriado
        const lowerMessage = message.toLowerCase();
        let indicatorType = 'thinking';
        
        if (lowerMessage.includes('criar') || lowerMessage.includes('gerar') || lowerMessage.includes('fazer')) {
            if (lowerMessage.includes('arquivo') || lowerMessage.includes('código') || lowerMessage.includes('html') || 
                lowerMessage.includes('css') || lowerMessage.includes('javascript') || lowerMessage.includes('python')) {
                indicatorType = 'generating';
            } else {
                indicatorType = 'coding';
            }
        } else if (lowerMessage.includes('trabalh') || lowerMessage.includes('process') || lowerMessage.includes('analis')) {
            indicatorType = 'processing';
        }
        
        this.showTyping(indicatorType);
        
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

    // ===== SISTEMA DE HISTÓRICO =====
    
    createNewChat() {
        console.log('🆕 Criando novo chat...');
        
        // Salva o chat atual se houver mensagens
        if (this.hasMessages && this.currentChatId) {
            this.saveChatSession();
        }
        
        // Cria novo chat
        this.currentChatId = this.generateChatId();
        this.clearMessages();
        
        // Se não há outros chats, volta para o modo simples
        if (this.chatSessions.length === 0) {
            this.transitionToSimpleMode();
        } else {
            this.showCentralLogo();
        }
        
        this.updateChatHistory();
        
        console.log('✅ Novo chat criado:', this.currentChatId);
    }
    
    generateChatId() {
        return 'chat_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }
    
    clearMessages() {
        this.messagesContainer.innerHTML = '';
        this.hasMessages = false;
    }
    
    showCentralLogo() {
        const centralLogo = this.mainContainer.querySelector('.central-logo');
        if (centralLogo) {
            centralLogo.style.display = 'block';
            centralLogo.classList.remove('hidden');
        }
    }
    
    hideCentralLogo() {
        const centralLogo = this.mainContainer.querySelector('.central-logo');
        if (centralLogo) {
            centralLogo.classList.add('hidden');
            setTimeout(() => {
                centralLogo.style.display = 'none';
            }, 600);
        }
    }
    
    saveChatSession() {
        if (!this.currentChatId) return;
        
        const messages = Array.from(this.messagesContainer.children).map(msg => ({
            type: msg.classList.contains('user') ? 'user' : 'bot',
            content: msg.querySelector('.message-content')?.innerHTML || '',
            timestamp: Date.now()
        }));
        
        if (messages.length === 0) return;
        
        const chatSession = {
            id: this.currentChatId,
            title: this.generateChatTitle(messages[0]),
            messages,
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        
        // Remove chat existente se já estiver na lista
        this.chatSessions = this.chatSessions.filter(chat => chat.id !== this.currentChatId);
        
        // Adiciona no início da lista
        this.chatSessions.unshift(chatSession);
        
        // Mantém apenas os últimos 50 chats
        if (this.chatSessions.length > 50) {
            this.chatSessions.splice(50);
        }
        
        // Salva no localStorage
        this.saveChatSessionsToStorage();
    }
    
    generateChatTitle(firstMessage) {
        if (!firstMessage || !firstMessage.content) return 'Novo Chat';
        
        const text = firstMessage.type === 'user' 
            ? firstMessage.content.replace(/<[^>]*>/g, '').trim()
            : 'Novo Chat';
        
        return text.length > 40 ? text.substring(0, 40) + '...' : text;
    }
    
    saveChatSessionsToStorage() {
        try {
            localStorage.setItem('chatSessions', JSON.stringify(this.chatSessions));
        } catch (error) {
            console.error('Erro ao salvar chats:', error);
        }
    }
    
    loadChatSessionsFromStorage() {
        try {
            const stored = localStorage.getItem('chatSessions');
            if (stored) {
                this.chatSessions = JSON.parse(stored);
                this.updateChatHistory();
            }
        } catch (error) {
            console.error('Erro ao carregar chats:', error);
            this.chatSessions = [];
        }
    }
    
    updateChatHistory() {
        if (!this.chatHistory) return;
        
        this.chatHistory.innerHTML = '';
        
        this.chatSessions.forEach(chat => {
            const chatItem = this.createChatHistoryItem(chat);
            this.chatHistory.appendChild(chatItem);
        });
    }
    
    createChatHistoryItem(chat) {
        const item = document.createElement('div');
        item.className = 'chat-history-item';
        if (chat.id === this.currentChatId) {
            item.classList.add('active');
        }
        
        const date = new Date(chat.createdAt);
        const dateStr = this.formatChatDate(date);
        
        const preview = chat.messages.length > 1 
            ? chat.messages[1].content.replace(/<[^>]*>/g, '').substring(0, 50) + '...'
            : 'Chat vazio';
        
        item.innerHTML = `
            <div class="chat-title">${chat.title}</div>
            <div class="chat-preview">${preview}</div>
            <div class="chat-date">${dateStr}</div>
        `;
        
        item.addEventListener('click', () => this.loadChatSession(chat.id));
        
        return item;
    }
    
    formatChatDate(date) {
        const now = new Date();
        const diff = now.getTime() - date.getTime();
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        
        if (days === 0) return 'Hoje';
        if (days === 1) return 'Ontem';
        if (days < 7) return `${days} dias atrás`;
        
        return date.toLocaleDateString('pt-BR', { 
            day: '2-digit', 
            month: '2-digit' 
        });
    }
    
    loadChatSession(chatId) {
        console.log('📂 Carregando chat:', chatId);
        
        // Salva o chat atual antes de trocar
        if (this.hasMessages && this.currentChatId && this.currentChatId !== chatId) {
            this.saveChatSession();
        }
        
        const chat = this.chatSessions.find(c => c.id === chatId);
        if (!chat) {
            console.error('Chat não encontrado:', chatId);
            return;
        }
        
        this.currentChatId = chatId;
        this.clearMessages();
        this.hideCentralLogo();
        
        // Recarrega as mensagens
        chat.messages.forEach(msg => {
            const messageElement = document.createElement('div');
            messageElement.className = `message ${msg.type}`;
            messageElement.innerHTML = `
                <div class="message-avatar">${this.createAvatar(msg.type).outerHTML}</div>
                <div class="message-content">${msg.content}</div>
            `;
            this.messagesContainer.appendChild(messageElement);
        });
        
        this.hasMessages = chat.messages.length > 0;
        this.scrollToBottom();
        this.updateChatHistory();
        
        console.log('✅ Chat carregado com', chat.messages.length, 'mensagens');
    }
    
    toggleSidebar() {
        this.sidebarCollapsed = !this.sidebarCollapsed;
        
        if (this.sidebar) {
            this.sidebar.classList.toggle('collapsed', this.sidebarCollapsed);
        }
        
        console.log('📱 Sidebar:', this.sidebarCollapsed ? 'fechada' : 'aberta');
    }

    // ===== TRANSIÇÕES DE MODO =====
    
    transitionToChatMode() {
        console.log('🔄 Transicionando para modo chat...');
        
        const appLayout = document.getElementById('app-layout');
        const centralLogo = this.mainContainer.querySelector('.central-logo');
        const messagesContainer = this.messagesContainer;
        
        if (!appLayout) return;
        
        // Fase 1: Fade out do logo central
        if (centralLogo) {
            centralLogo.classList.add('hidden');
        }
        
        // Fase 2: Após 300ms, muda o layout
        setTimeout(() => {
            appLayout.classList.remove('simple-mode');
            appLayout.classList.add('chat-mode');
            
            // Mostra o container de mensagens
            if (messagesContainer) {
                messagesContainer.classList.add('visible');
            }
            
            // Carrega o histórico se ainda não foi carregado
            if (this.chatSessions.length === 0) {
                this.loadChatSessionsFromStorage();
            }
            
        }, 300);
        
        // Fase 3: Após 800ms, esconde completamente o logo
        setTimeout(() => {
            if (centralLogo) {
                centralLogo.style.display = 'none';
            }
        }, 800);
        
        console.log('✅ Transição para modo chat iniciada');
    }
    
    transitionToSimpleMode() {
        console.log('🔄 Transicionando para modo simples...');
        
        const appLayout = document.getElementById('app-layout');
        const centralLogo = this.mainContainer.querySelector('.central-logo');
        const messagesContainer = this.messagesContainer;
        
        if (!appLayout) return;
        
        // Fase 1: Esconde mensagens
        if (messagesContainer) {
            messagesContainer.classList.remove('visible');
        }
        
        // Fase 2: Após 300ms, muda o layout
        setTimeout(() => {
            appLayout.classList.remove('chat-mode');
            appLayout.classList.add('simple-mode');
            
            // Mostra o logo central
            if (centralLogo) {
                centralLogo.style.display = 'block';
                setTimeout(() => {
                    centralLogo.classList.remove('hidden');
                }, 50);
            }
            
        }, 300);
        
        console.log('✅ Transição para modo simples iniciada');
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

// Inicialização de backup simplificada
setTimeout(() => {
    if (!window.chatApp || !window.chatApp.isConnected) {
        console.log('🔄 Aplicando inicialização de backup...');
        
        const messageInput = document.getElementById('message-input');
        const sendBtn = document.getElementById('send-btn');
        
        if (messageInput && sendBtn) {
            // Remove listeners existentes e adiciona novos
            const newSendBtn = sendBtn.cloneNode(true);
            const newMessageInput = messageInput.cloneNode(true);
            
            sendBtn.parentNode.replaceChild(newSendBtn, sendBtn);
            messageInput.parentNode.replaceChild(newMessageInput, messageInput);
            
            // Setup básico
            const socket = io();
            let connected = false;
            
            socket.on('connect', () => {
                connected = true;
                newSendBtn.disabled = false;
                console.log('✅ Backup conectado');
            });
            
            // Event listeners
            newSendBtn.addEventListener('click', () => {
                const msg = newMessageInput.value.trim();
                if (msg && connected) {
                    socket.emit('user_message', { message: msg });
                    newMessageInput.value = '';
                    console.log('📤 Mensagem enviada (backup)');
                }
            });
            
            newMessageInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    newSendBtn.click();
                }
            });
            
            console.log('✅ Backup aplicado com sucesso');
        }
    }
}, 2000);
