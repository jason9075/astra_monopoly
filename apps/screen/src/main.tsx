import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';

/** A render crash shows what broke and a reload button instead of a blank projector. */
class Crash extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="pingate">
        <h1>主畫面出錯了</h1>
        <div className="mut" style={{ maxWidth: 720, textAlign: 'center' }}>{this.state.err.message}</div>
        <button className="startbtn" onClick={() => location.reload()}>重新整理</button>
      </div>
    );
  }
}
createRoot(document.getElementById('root')!).render(<Crash><App /></Crash>);
