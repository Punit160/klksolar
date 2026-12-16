import { useEffect, useState } from 'react';
import classNames from 'classnames';
import { Dropdown, Offcanvas } from 'react-bootstrap';
import SimpleBar from 'simplebar-react';

import { Logo, Icon, MediaGroup, MediaText, LinkList, CustomDropdownToggle, CustomDropdownMenu, Schedule } from '@/components';
import { fleetGroup, formatDate, workingState } from '@/data/rmsData';
import { useRms } from '@/data/RmsContext';

import Menu from './Menu'

import ToggleSidebar from '../Toggle/Sidebar'
import ToggleNavbar from '../Toggle/Navbar'

import { useLayout, useLayoutUpdate } from './../LayoutProvider'
import { useAuth } from '@/data/AuthContext'

function QuickNav({className,...props}) {
    const compClass = classNames({
        "nk-quick-nav": true,
        [className]: className,
    })
  return (
    <ul className={compClass}>{props.children}</ul>
  )
}

function QuickNavItem({className, ...props}) {
    const compClass = classNames({
        "d-inline-flex": true,
        [className]: className,
    })
  return (
    <li className={compClass}>{props.children}</li>
  )
}

function formatRemain(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

function RefreshTimer() {
  const { refreshAt, intervalMinutes, syncEnabled, syncRunning } = useRms();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const remaining = refreshAt ? Math.max(0, Date.parse(refreshAt) - now) : null;
  const label = !syncEnabled ? "Refresh off" : syncRunning ? "Refreshing" : "Refresh in";
  const time = !syncEnabled ? `${intervalMinutes} min` : remaining == null ? "—" : formatRemain(remaining);
  const title = !syncEnabled
    ? "Automatic readings are turned off."
    : `Readings refresh every ${intervalMinutes} minutes, the interval set on Data sync.`;
  return (
    <div className="rms-sync-chip rms-refresh-chip" title={title}>
      <span>{label}</span>
      <strong>{time}</strong>
    </div>
  );
}

function Header() {
  const [showOffcanvas, setShowOffcanvas] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem("klk-theme") === "dark");
  const { user, logout } = useAuth();
  const { live, reportDate, plants, summaryFor, viewPlant } = useRms();
  const alerts = plants
    .map((plant) => {
      const view = viewPlant(plant);
      const summary = summaryFor(plant);
      const state = workingState(view, reportDate, summary);
      return { plant: view, summary, state };
    })
    .filter((item) => {
      const group = fleetGroup(item.state.key);
      return group === "offline" || group === "partial";
    });
  const alertCount = alerts.length;
  const toggleTheme = () => {
    const next = !dark;
    localStorage.setItem("klk-theme", next ? "dark" : "light");
    setDark(next);
    window.dispatchEvent(new Event("klk-theme"));
  };

  const layout = useLayout();
  const layoutUpdate = useLayoutUpdate();

  const compClass = classNames({
    "nk-header nk-header-fixed": true,
    [`is-${layout.headerVariant}`]: layout.headerVariant,
  });

  const navClass = classNames({
    "nk-header-menu nk-navbar": true,
    "navbar-active": layout.headerActive,
    // eslint-disable-next-line
    "navbar-mobile": layout.headerTransition || layout.breaks[layout.headerCollapse] > window.innerWidth,
  });

  // offcanvas
  const handleOffcanvasClose = () => setShowOffcanvas(false);
  const handleOffcanvasShow = () => setShowOffcanvas(true);
  const initials = (user?.name || "KLK")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <>
        <div className={compClass}>
            <div className="container-fluid">
                <div className="nk-header-wrap">
                <div className="nk-header-logo">
                    <ToggleSidebar variant="zoom" icon={layout.sidebarCompact ? "chevrons-right" : "menu"} />
                    <ToggleNavbar className="me-2" />
                    <Logo />
                </div>
                {layout.headerActive && <div className="navbar-overlay" onClick={layoutUpdate.headerMobile}></div>}
                <nav className={navClass}>
                    <Menu />
                </nav>
                <div className="nk-header-tools">
                    <QuickNav>
                        <QuickNavItem>
                            <RefreshTimer />
                        </QuickNavItem>
                        <QuickNavItem className="d-none d-md-inline-flex">
                            <div className="rms-sync-chip">
                                <span>{live ? "Live plants" : "Last reading"}</span>
                                <strong>{formatDate(reportDate)}</strong>
                            </div>
                        </QuickNavItem>
                        <QuickNavItem>
                            <button className="btn-icon btn btn-zoom btn-md rms-bell" onClick={toggleTheme} aria-label="Switch theme">
                                <Icon name={dark ? "sun" : "moon"}></Icon>
                            </button>
                        </QuickNavItem>
                        <QuickNavItem>
                            <button className="btn-icon btn btn-zoom btn-sm d-sm-none rms-bell" onClick={handleOffcanvasShow} aria-label="Working alerts">
                                <Icon name="bell"></Icon>
                                {alertCount > 0 && <span className="rms-bell-badge">{alertCount > 99 ? "99+" : alertCount}</span>}
                            </button>
                            <button className="btn-icon btn btn-zoom btn-md d-none d-sm-inline-flex rms-bell" onClick={handleOffcanvasShow} aria-label="Working alerts">
                                <Icon name="bell"></Icon>
                                {alertCount > 0 && <span className="rms-bell-badge">{alertCount > 99 ? "99+" : alertCount}</span>}
                            </button>
                        </QuickNavItem>
                        <Dropdown as={QuickNavItem}>
                            <Dropdown.Toggle bsPrefix as={CustomDropdownToggle}>
                                <span className="rms-avatar" aria-hidden="true">{initials}</span>
                            </Dropdown.Toggle>
                            <Dropdown.Menu className="dropdown-menu-md" as={CustomDropdownMenu}> 
                                <div className="dropdown-content dropdown-content-x-lg py-3 border-bottom border-light">
                                    <MediaGroup>
                                        <span className="rms-avatar rms-avatar-lg">{initials}</span>
                                        <MediaText>
                                            <div className="lead-text">{user?.name || "Account"}</div>
                                            <span className="sub-text">{user?.email || user?.role}</span>
                                        </MediaText>
                                    </MediaGroup>
                                </div>
                                <div className="dropdown-content dropdown-content-x-lg py-3">
                                    <LinkList>
                                        <li>
                                            <button type="button" className="btn btn-link link-list-link px-0" onClick={logout}>
                                                <Icon name="signout"></Icon><span>Log Out</span>
                                            </button>
                                        </li>
                                    </LinkList>
                                </div>
                            </Dropdown.Menu>
                        </Dropdown>
                    </QuickNav>
                </div>
                </div>
            </div>
        </div>

        <Offcanvas className="offcanvas-size-lg" placement="end" show={showOffcanvas} onHide={handleOffcanvasClose}>
            <Offcanvas.Header closeButton className="border-bottom border-light">
                <Offcanvas.Title>Working alerts</Offcanvas.Title>
            </Offcanvas.Header>
            <Offcanvas.Body>
                <SimpleBar>
                    {alerts.length === 0 && <p className="small text-light mb-0">No plants need attention for this day.</p>}
                    {alerts.length > 0 && (
                    <Schedule>
                        {alerts.slice(0, 8).map((item, index) => (
                            <Schedule.Item key={item.plant.consumer.consumer_id} symbol="active" contentClass={index === alerts.length - 1 ? "nk-schedule-content-no-border" : undefined}>
                                <span className="smaller">{formatDate(reportDate)}</span>
                                <div className="h6">{item.plant.consumer.first_name} {item.plant.consumer.last_name}</div>
                                <p className="small mb-0">{item.plant.consumer.consumer_id} · {item.plant.registration?.error_code || item.plant.deviceMode} · {item.summary.total_energy_kwh} kWh</p>
                            </Schedule.Item>
                        ))}
                    </Schedule>
                    )}
                </SimpleBar>
            </Offcanvas.Body>
        </Offcanvas>
    </>
  )
}

export default Header