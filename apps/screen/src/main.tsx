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
/** Phones (and phone-sized touch screens) can't run the 3D host screen well; players belong on /m/. */
const isPhone = /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent)
  || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600);

function UseComputer() {
  return (
    <div className="pingate">
      <h1>請用電腦開啟網頁</h1>
      <div className="mut" style={{ maxWidth: 520, textAlign: 'center' }}>這是投影用的主持畫面,需要在電腦上開啟。玩家請改用手機版。</div>
      <a className="startbtn" href="/m/" style={{ textDecoration: 'none' }}>前往玩家手機版</a>
    </div>
  );
}

// skip mounting the 3D app on phones entirely: no model downloads, no WebGL
createRoot(document.getElementById('root')!).render(isPhone ? <UseComputer /> : <Crash><App /></Crash>);
