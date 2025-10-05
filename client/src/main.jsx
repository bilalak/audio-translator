import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import App from './App.jsx';
import Sender from './pages/Sender.jsx';
import Receiver from './pages/Receiver.jsx';
import SenderWebRTC from './pages/SenderWebRTC.jsx';

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      <Route element={<App />}>
        <Route path="/" element={
          <div className="container">
            <h1>Realtime Voice Translator</h1>
            <ul>
              <li><Link to="/sender">Sender (WS)</Link></li>
              <li><Link to="/receiver">Receiver (WS)</Link></li>
              <li><Link to="/sender-webrtc">Sender (WebRTC)</Link></li>
            </ul>
          </div>
        } />
        <Route path="/sender" element={<Sender />} />
        <Route path="/receiver" element={<Receiver />} />
        <Route path="/sender-webrtc" element={<SenderWebRTC />} />
      </Route>
    </Routes>
  </BrowserRouter>
);
