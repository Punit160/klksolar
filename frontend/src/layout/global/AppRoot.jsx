import React, { useEffect, useState } from 'react'
import classNames from "classnames"

import {useLayout} from './../default/LayoutProvider';
import { sunNow } from '@/data/dayPhase';

function AppRoot({className, ...props}) {
  const layout = useLayout();
  const [phase, setPhase] = useState(() => sunNow().phase);
  const [dark, setDark] = useState(() => localStorage.getItem("klk-theme") === "dark");
  useEffect(() => {
    const timer = setInterval(() => setPhase(sunNow().phase), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const sync = () => setDark(localStorage.getItem("klk-theme") === "dark");
    window.addEventListener("klk-theme", sync);
    return () => window.removeEventListener("klk-theme", sync);
  }, []);
  const compClass = classNames({
    "nk-app-root": true,
    "rms-dark": dark,
    [`rms-phase-${phase}`]: true,
    'sidebar-compact': layout.sidebarCompact,
    'sidebar-shown': layout.sidebarActive,
    'navbar-shown': layout.headerActive,
    [`${className}`]: className,
  });
  return (
    <div className={compClass} data-sidebar-collapse={layout.sidebarCollapse || 'lg'} data-navbar-collapse={layout.headerCollapse || 'lg'}>
        {props.children}
    </div>
  )
}

export default AppRoot