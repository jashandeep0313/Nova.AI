class NovaUI {
  constructor() {
    this.sessionId = localStorage.getItem('nova_session_id') || this.generateUUID();
    localStorage.setItem('nova_session_id', this.sessionId);
    
    this.currentImageB64 = null;
    this.isGenerating = false;
    
    this.initDOM();
    this.bindEvents();
    this.loadHistory();
  }

  generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  initDOM() {
    // Views
    this.heroView = document.getElementById('heroView');
    this.chatView = document.getElementById('chatView');
    this.chatMessages = document.getElementById('chatMessages');
    this.historyContainer = document.getElementById('historyContainer');
    this.searchInput = document.getElementById('searchChats');

    // Inputs & Previews
    this.textInputs = document.querySelectorAll('.input-text');
    this.previewContainers = document.querySelectorAll('.image-preview-container');
    this.previewImgs = [document.getElementById('imagePreview1'), document.getElementById('imagePreview2')];

    // File Input (hidden)
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'image/*';
    this.fileInput.style.display = 'none';
    document.body.appendChild(this.fileInput);
    
    // Auto-greeting
    const h = new Date().getHours();
    const g = h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
    const heroH1 = document.getElementById('hero-heading');
    if(heroH1) heroH1.innerHTML = `Good ${g}, User.<br/>Can I help you with anything?`;
  }

  bindEvents() {
    // Unified Buttons
    document.querySelectorAll('.btn-send').forEach(b => b.addEventListener('click', () => this.handleSend()));
    document.querySelectorAll('.btn-upload').forEach(b => b.addEventListener('click', () => this.fileInput.click()));
    document.querySelectorAll('.btn-image').forEach(b => b.addEventListener('click', () => this.insertCommand('Create an image of ')));
    document.querySelectorAll('.btn-search').forEach(b => b.addEventListener('click', () => this.insertCommand('Search the web for ')));
    document.querySelectorAll('.btn-clear-image').forEach(b => b.addEventListener('click', () => this.clearImage()));
    
    // Mic Toggle
    document.querySelectorAll('.btn-mic').forEach(b => {
      let active = false;
      b.addEventListener('click', (e) => {
        active = !active;
        const btn = e.currentTarget;
        btn.style.background = active ? 'rgba(99,102,241,.3)' : '';
        btn.style.color = active ? '#a5b4fc' : '';
        btn.querySelector('i').className = active ? 'fa-solid fa-microphone-slash' : 'fa-solid fa-microphone';
      });
    });

    // Enter to Send
    this.textInputs.forEach(inp => {
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.handleSend();
        }
      });
      inp.addEventListener('input', () => {
        inp.style.height = 'auto';
        inp.style.height = Math.min(inp.scrollHeight, 180) + 'px';
      });
    });

    // File Upload Handler
    this.fileInput.addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        this.currentImageB64 = ev.target.result;
        this.previewContainers.forEach(c => c.style.display = 'block');
        this.previewImgs.forEach(img => img.src = this.currentImageB64);
      };
      reader.readAsDataURL(file);
    });

    // Sidebar & Menus
    document.getElementById('newChatBtn')?.addEventListener('click', () => this.startNewChat());
    document.getElementById('hamburger')?.addEventListener('click', () => document.getElementById('sidebar').classList.add('open'));
    document.getElementById('overlay')?.addEventListener('click', () => document.getElementById('sidebar').classList.remove('open'));
    
    // Search Chats
    this.searchInput?.addEventListener('input', (e) => this.filterHistory(e.target.value.toLowerCase()));
    
    // Cmd+K
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        this.searchInput?.focus();
      }
    });

    // Suggestion Cards
    document.querySelectorAll('.card').forEach(card => {
      card.addEventListener('click', () => {
        const prompts = {
          'card-budget': 'Help me create a smart budget plan for this month.',
          'card-analytics': 'Show me an analytics overview of my recent data.',
          'card-spending': 'Analyse my spending habits and suggest improvements.'
        };
        const activeInput = this.heroView.style.display === 'none' ? this.textInputs[1] : this.textInputs[0];
        activeInput.value = prompts[card.id] || '';
        this.handleSend();
      });
    });
  }

  insertCommand(cmd) {
    const activeInput = this.heroView.style.display === 'none' ? this.textInputs[1] : this.textInputs[0];
    activeInput.value = cmd;
    activeInput.focus();
  }

  clearImage() {
    this.currentImageB64 = null;
    this.previewContainers.forEach(c => c.style.display = 'none');
    this.previewImgs.forEach(img => img.src = '');
    this.fileInput.value = '';
  }

  startNewChat() {
    this.sessionId = this.generateUUID();
    localStorage.setItem('nova_session_id', this.sessionId);
    this.heroView.style.display = '';
    this.chatView.classList.remove('active');
    this.chatMessages.innerHTML = '';
    this.clearImage();
    this.textInputs.forEach(i => { i.value = ''; i.style.height = 'auto'; });
  }

  // --- Chat & Streaming Logic --- //

  addMessage(text, role, imageB64 = null) {
    const row = document.createElement('div');
    row.className = `msg-row ${role}`;
    const av = document.createElement('div');
    av.className = `msg-avatar ${role === 'user' ? 'user-av' : 'ai'}`;
    av.textContent = role === 'user' ? 'J' : 'A';
    
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    
    let contentHtml = '';
    if (imageB64) {
      contentHtml += `<img src="${imageB64}" style="max-width:100%; border-radius:8px; margin-bottom:10px;" />`;
    }
    
    if (role === 'ai') {
      contentHtml += typeof marked !== 'undefined' ? marked.parse(text) : text;
    } else {
      contentHtml += text; // Plain text for user
    }
    
    bubble.innerHTML = contentHtml;

    if (role === 'user') { row.appendChild(bubble); row.appendChild(av); }
    else                 { row.appendChild(av);     row.appendChild(bubble); }
    
    this.chatMessages.appendChild(row);
    this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    return bubble;
  }

  async handleSend() {
    if (this.isGenerating) return;
    
    const activeInput = this.heroView.style.display === 'none' ? this.textInputs[1] : this.textInputs[0];
    const text = activeInput.value.trim();
    const imagePayload = this.currentImageB64;
    
    if (!text && !imagePayload) return;

    // UI Updates
    activeInput.value = '';
    activeInput.style.height = 'auto';
    this.heroView.style.display = 'none';
    this.chatView.classList.add('active');
    this.clearImage();

    // Show User Message
    this.addMessage(text, 'user', imagePayload);
    
    // Prepare AI Bubble
    const aiBubble = this.addMessage('', 'ai');
    aiBubble.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
    this.isGenerating = true;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: this.sessionId,
          question: text,
          image_base64: imagePayload
        })
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let aiFullText = "";
      aiBubble.innerHTML = ""; // Clear typing dots

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunkStr = decoder.decode(value, { stream: true });
        const lines = chunkStr.split("\n\n");
        
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = JSON.parse(line.replace("data: ", ""));
            
            if (data.type === 'image') {
              // Image generation response
              aiFullText = `<img src="${data.url}" style="width:100%; border-radius:8px;" />`;
              aiBubble.innerHTML = aiFullText;
            } else if (data.chunk) {
              // Standard text chunk
              aiFullText += data.chunk;
              aiBubble.innerHTML = typeof marked !== 'undefined' ? marked.parse(aiFullText) : aiFullText;
            }
            this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
          }
        }
      }
      this.loadHistory(); // Refresh history after message sent
    } catch (err) {
      console.error(err);
      aiBubble.innerHTML = "Sorry, I encountered an error communicating with the server.";
    } finally {
      this.isGenerating = false;
    }
  }

  // --- History Management --- //

  async loadHistory() {
    try {
      const res = await fetch('/api/history');
      const chats = await res.json();
      this.renderHistory(chats);
    } catch (e) {
      console.error("Failed to load history", e);
    }
  }

  renderHistory(chats) {
    this.historyContainer.innerHTML = '';
    if (!chats.length) {
      this.historyContainer.innerHTML = '<div class="history-item" style="opacity: 0.5;">No recent chats</div>';
      return;
    }

    const today = new Date().toDateString();
    let lastDateStr = null;

    chats.forEach(chat => {
      const chatDate = new Date(chat.updated_at).toDateString();
      const dateLabel = chatDate === today ? "Today" : chatDate;
      
      if (dateLabel !== lastDateStr) {
        const label = document.createElement('div');
        label.className = 'section-label';
        label.textContent = dateLabel;
        this.historyContainer.appendChild(label);
        lastDateStr = dateLabel;
      }

      const item = document.createElement('div');
      item.className = 'history-item';
      item.dataset.title = chat.title.toLowerCase();
      
      item.innerHTML = `
        <span class="chat-title-text">${chat.title}</span>
        <div class="chat-actions">
          <i class="fa-solid fa-pen edit-chat" title="Rename"></i>
          <i class="fa-solid fa-trash delete-chat" title="Delete"></i>
        </div>
      `;

      // Click to load chat
      item.addEventListener('click', (e) => {
        if (e.target.classList.contains('fa-trash') || e.target.classList.contains('fa-pen')) return;
        this.loadChatSession(chat);
      });

      // Rename
      item.querySelector('.edit-chat').addEventListener('click', async () => {
        const newTitle = prompt("Enter new chat title:", chat.title);
        if (newTitle && newTitle.trim() !== "") {
          await fetch(`/api/history/${chat.session_id}`, {
            method: 'PUT',
            headers:{'Content-Type':'application/json'},
            body: JSON.stringify({title: newTitle.trim()})
          });
          this.loadHistory();
        }
      });

      // Delete
      item.querySelector('.delete-chat').addEventListener('click', async () => {
        if (confirm("Are you sure you want to delete this chat?")) {
          await fetch(`/api/history/${chat.session_id}`, { method: 'DELETE' });
          if (this.sessionId === chat.session_id) this.startNewChat();
          this.loadHistory();
        }
      });

      this.historyContainer.appendChild(item);
    });
  }

  loadChatSession(chat) {
    this.sessionId = chat.session_id;
    localStorage.setItem('nova_session_id', this.sessionId);
    
    this.heroView.style.display = 'none';
    this.chatView.classList.add('active');
    this.chatMessages.innerHTML = '';
    
    chat.messages.forEach(msg => {
      if (msg.user) this.addMessage(msg.user, 'user', msg.image);
      if (msg.ai) this.addMessage(msg.ai, 'ai');
    });
    
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('overlay').classList.remove('open');
  }

  filterHistory(query) {
    document.querySelectorAll('.history-item').forEach(item => {
      const title = item.dataset.title || "";
      item.style.display = title.includes(query) ? '' : 'none';
    });
  }
}

// Initialize application
document.addEventListener('DOMContentLoaded', () => {
  window.novaApp = new NovaUI();
});
