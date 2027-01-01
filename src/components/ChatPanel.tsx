import { useState, useRef, useEffect } from 'react';
import type { ChatMessage } from '../lib/types';

interface ChatPanelProps {
  messages: ChatMessage[];
  onSend: (text: string, teamChat: boolean) => void;
  mySide: 'w' | 'b' | null;
  teamEnabled?: boolean;
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || '?';
}

export default function ChatPanel({ messages, onSend, mySide, teamEnabled = true }: ChatPanelProps) {
  const [tab, setTab] = useState<'all' | 'team'>('all');
  const [input, setInput] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!teamEnabled && tab === 'team') setTab('all');
  }, [teamEnabled, tab]);

  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages, tab]);

  const filtered = messages.filter(message =>
    tab === 'all' ? !message.teamChat : Boolean(teamEnabled && message.teamChat && message.side === mySide),
  );

  function handleSend() {
    const text = input.trim();
    if (!text) return;
    onSend(text, tab === 'team' && teamEnabled);
    setInput('');
  }

  return (
    <div className="chat-panel">
      <div className="chat-tabs">
        <button className={`chat-tab ${tab === 'all' ? 'chat-tab--active' : ''}`} onClick={() => setTab('all')}>Общий чат</button>
        <button
          className={`chat-tab ${tab === 'team' ? 'chat-tab--active' : ''}`}
          onClick={() => teamEnabled && setTab('team')}
          disabled={!teamEnabled}
          title={teamEnabled ? 'Приватный чат команды' : 'Доступен в режиме 2×2'}
        >Чат команды</button>
      </div>
      <div className="chat-messages" ref={messagesRef}>
        {filtered.length === 0 && <div className="chat-empty">{tab === 'all' ? 'Сообщений пока нет' : 'Чат команды пуст'}</div>}
        {filtered.map(message => (
          <div key={message.id} className="chat-message">
            <div className="chat-message__avatar" style={{ background: message.color || '#6B7280' }}>{initials(message.playerName)}</div>
            <div className="chat-message__content">
              <div className="chat-message__name">{message.playerName}{message.teamChat ? ' · команда' : ''}</div>
              <div className="chat-message__text">{message.text}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="chat-input">
        <input
          value={input}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => event.key === 'Enter' && handleSend()}
          placeholder={tab === 'team' ? 'Сообщение команде...' : 'Общее сообщение...'}
          maxLength={300}
        />
        <button onClick={handleSend} disabled={!input.trim()}>Отправить</button>
      </div>
    </div>
  );
}
