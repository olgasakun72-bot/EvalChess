function App() {
  return (
    <div style={{ padding: '40px', textAlign: 'center' }}>
      <h1 style={{ fontSize: '48px', color: '#4F46E5' }}>♛ EvalChess</h1>
      <p style={{ fontSize: '24px', color: '#1A1D23' }}>React работает!</p>
      <p style={{ fontSize: '16px', color: '#6B7280' }}>
        Версия: 1.0.0 | {new Date().toISOString()}
      </p>
      <div style={{ marginTop: '40px', padding: '20px', background: '#F5F6F8', borderRadius: '16px' }}>
        <p>Если вы видите этот текст — приложение работает корректно</p>
        <p style={{ fontSize: '12px', color: '#9CA3AF', marginTop: '10px' }}>
          Базовая сборка для GitHub Pages
        </p>
      </div>
    </div>
  );
}

export default App;
