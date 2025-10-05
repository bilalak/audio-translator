import React from 'react';
import { Outlet, Link } from 'react-router-dom';
export default function App() {
  return (<>
    <header className="container"><Link to="/">← Home</Link></header>
    <Outlet />
  </>);
}