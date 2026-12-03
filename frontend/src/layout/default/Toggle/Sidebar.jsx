import React, { useEffect, useState } from 'react'
import classNames from 'classnames';
import Button from 'react-bootstrap/Button';

import { Icon } from '@/components';
import {useLayout, useLayoutUpdate} from './../LayoutProvider';

function Sidebar({icon,variant}) {
  const layout = useLayout();
  const layoutUpdate = useLayoutUpdate();
  const [mobile, setMobile] = useState(() => window.innerWidth < 992);
  useEffect(() => {
    const onResize = () => setMobile(window.innerWidth < 992);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const label = mobile
    ? (layout.sidebarActive ? "Close menu" : "Open menu")
    : (layout.sidebarCompact ? "Open sidebar" : "Collapse sidebar");

  const btnClass = classNames({
    'btn-icon text-light d-none d-sm-inline-flex sidebar-toggle': true,
    'active': layout.sidebarActive
  })

  const btnSmClass = classNames({
    'btn-icon text-light d-sm-none sidebar-toggle': true,
    'active': layout.sidebarActive
  })

  const collapse = () => {
    if (window.innerWidth >= 992) layoutUpdate.sidebarCompact();
    else layoutUpdate.sidebarMobile();
  };

  return (
    <div className="nk-sidebar-toggle me-n1">
        <Button size="sm" variant={ variant ||'no-hover'} onClick={collapse} className={btnSmClass} aria-label={label} aria-pressed={mobile ? layout.sidebarActive : layout.sidebarCompact}><Icon name={icon || 'arrow-left'}/></Button>
        <Button size="md" variant={ variant ||'no-hover'} onClick={collapse} className={btnClass} aria-label={label} aria-pressed={mobile ? layout.sidebarActive : layout.sidebarCompact}><Icon name={icon || 'arrow-left'}/></Button>
    </div>
  )
}

export default Sidebar;
