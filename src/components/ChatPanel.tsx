import { useState, useRef, useEffect } from 'react';
import type { ChatMessage } from '../lib/types';

interface ChatPanelProps {
  messages: ChatMessage[];
  onSend: (text: string, teamChat: boolean) => void;
  mySide: 'w' | 'b' | null;
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';
}

export default function ChatPanel({ messages, onSend, mySide }: ChatPanelProps) {
  const [tab, setTab] = useState<'all' | 'team'>('all');
  const [input, setInput] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [messages, tab]);

  const filtered = messages.filter(m =>
    tab === 'all' ? !m.teamChat : (m.teamChat && m.side === mySide)
  );

  function handleSend() {
    const text = input.trim();
    if (!text) return;
    onSend(text, tab === 'team');
    setInput('');
  }

  return (
    <div className="chat-panel">
      <div className="chat-tabs">
        <button
          className={`chat-tab ${tab === 'all' ? 'chat-tab--active' : ''}`}
          onClick={() => setTab('all')}
        >
          Общий
        </button>
        <button
          className={`chat-tab ${tab === 'team' ? 'chat-tab--active' : ''}`}
          onClick={() => setTab('team')}
        >
          Командный
        </button>
      </div>
      <div className="chat-messages" ref={messagesRef}>
        {filtered.length === 0 && (
          <div className="chat-empty">
            {tab === 'all' ? 'Сообщений пока нет' : 'Чат команды пуст'}
          </div>
        )}
        {filtered.map(msg => (
          <div key={msg.id} className="chat-message">
            <div className="chat-message__avatar" style={{ background: msg.color || '#6B7280' }}>
              {initials(msg.playerName)}
            </div>
            <div className="chat-message__content">
              <div className="chat-message__name">{msg.playerName}</div>
              <div className="chat-message__text">{msg.text}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="chat-input">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSend()}
          placeholder={tab === 'team' ? 'Сообщение команде...' : 'Общее сообщение...'}
        />
        <button onClick={handleSend}>Отправить</button>
      </div>
    </div>
  );
}
