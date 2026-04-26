class NovaUI {
  constructor() {
    this.deviceId = localStorage.getItem('nova_device_id') || this.generateUUID();
    localStorage.setItem('nova_device_id', this.deviceId);

    this.sessionId = localStorage.getItem('nova_session_id') || this.generateUUID();
    localStorage.setItem('nova_session_id', this.sessionId);
    
    this.currentImageB64 = null;
    this.isGenerating = false;
    
    this.initDOM();
    this.bindEvents();
    this.loadUserAndHistory();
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
    
    // Setup UI for dynamic user updates
    this.heroH1 = document.getElementById('hero-heading');
    this.profileName = document.querySelector('.profile-name');
    this.profileAvatar = document.querySelector('.profile-card .avatar');
    
    // Auto-greeting logic
    const h = new Date().getHours();
    this.greetingTime = h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
    
    // We will update the greeting text after loading user data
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

    // 3-dot Settings Menu
    const settingsBtn = document.getElementById('settingsBtn');
    const settingsMenu = document.getElementById('settingsMenu');
    if (settingsBtn && settingsMenu) {
      settingsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        settingsMenu.classList.toggle('open');
        document.getElementById('modelMenu')?.classList.remove('open');
        document.getElementById('profileMenu')?.classList.remove('open');
      });
    }
    document.getElementById('menuClearChat')?.addEventListener('click', () => {
      this.startNewChat();
      settingsMenu?.classList.remove('open');
    });
    document.getElementById('menuNewChat')?.addEventListener('click', () => {
      this.startNewChat();
      settingsMenu?.classList.remove('open');
    });

    // AI Model Dropdown
    const aiDropdown = document.getElementById('aiDropdown');
    const modelMenu = document.getElementById('modelMenu');
    if (aiDropdown && modelMenu) {
      aiDropdown.addEventListener('click', (e) => {
        e.stopPropagation();
        modelMenu.classList.toggle('open');
        settingsMenu?.classList.remove('open');
        document.getElementById('profileMenu')?.classList.remove('open');
      });
      document.querySelectorAll('.model-item').forEach(item => {
        item.addEventListener('click', () => {
          document.querySelectorAll('.model-item').forEach(i => i.classList.remove('selected'));
          item.classList.add('selected');
          const label = document.getElementById('aiModelLabel');
          if (label) label.textContent = item.dataset.model;
          modelMenu.classList.remove('open');
        });
      });
    }

    // Profile Dropdown
    const profileCard = document.getElementById('profileCard');
    const profileMenu = document.getElementById('profileMenu');
    if (profileCard && profileMenu) {
      profileCard.addEventListener('click', (e) => {
        e.stopPropagation();
        profileMenu.classList.toggle('open');
        settingsMenu?.classList.remove('open');
        modelMenu?.classList.remove('open');
      });
    }

    // Close all dropdowns when clicking outside
    document.addEventListener('click', (e) => {
      if (settingsMenu && !e.target.closest('#settingsBtn') && !e.target.closest('#settingsMenu'))
        settingsMenu.classList.remove('open');
      if (modelMenu && !e.target.closest('#aiDropdown') && !e.target.closest('#modelMenu'))
        modelMenu.classList.remove('open');
      if (profileMenu && !e.target.closest('#profileCard') && !e.target.closest('#profileMenu'))
        profileMenu.classList.remove('open');
    });
    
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
    av.textContent = role === 'user' ? (this.userInitial || 'U') : 'A';
    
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
          device_id: this.deviceId,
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

  async loadUserAndHistory() {
    try {
      const res = await fetch(`/api/user?device_id=${this.deviceId}`);
      const data = await res.json();
      if (data.name) {
        this.updateUserUI(data.name);
      } else {
        // Show Welcome Modal
        this.showWelcomeModal();
      }
    } catch (e) {
      console.error('Error fetching user', e);
      this.updateUserUI('User');
    }
    this.loadHistory();
  }

  updateUserUI(name) {
    this.userName = name;
    this.userInitial = name.charAt(0).toUpperCase();
    if(this.heroH1) this.heroH1.innerHTML = `Good ${this.greetingTime}, ${this.userName}.<br/>Can I help you with anything?`;
    if(this.profileName) this.profileName.textContent = this.userName;
    if(this.profileAvatar) this.profileAvatar.textContent = this.userInitial;
  }

  showWelcomeModal(isEdit = false) {
    const modal = document.getElementById('welcomeModal');
    if (!modal) return;
    
    if (isEdit) {
      document.getElementById('modalTitle').textContent = 'Edit Profile';
      document.getElementById('modalSub').textContent = 'Update your display name:';
      document.getElementById('nameInput').value = this.userName || '';
    } else {
      document.getElementById('modalTitle').textContent = 'Welcome to Nova AI';
      document.getElementById('modalSub').textContent = 'Let\'s personalize your experience. What is your name?';
      document.getElementById('nameInput').value = '';
    }
    
    modal.classList.add('active');
    setTimeout(() => document.getElementById('nameInput').focus(), 100);
  }

  async saveName(name) {
    if(!name) return;
    try {
      await fetch('/api/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: this.deviceId, name: name })
      });
      this.updateUserUI(name);
      const modal = document.getElementById('welcomeModal');
      if(modal) modal.classList.remove('active');
    } catch (e) {
      console.error('Failed to save name', e);
    }
  }

  async loadHistory() {
    try {
      const res = await fetch(`/api/history?device_id=${this.deviceId}`);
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
