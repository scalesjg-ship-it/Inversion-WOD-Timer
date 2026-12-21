export type RouteParams = Record<string, string | undefined>;

export type AppRoute = {
  path: string;
  params: RouteParams;
};

export type Href = string | { pathname: string; params?: RouteParams };

const TAB_PATHS = new Set(['/', '/brand', '/help', '/remote']);

export function normalizePath(path: string): string {
  const bare = path.split('?')[0] ?? '/';
  if (!bare || bare === '/') return '/';
  return bare.startsWith('/') ? bare.replace(/\/+$/, '') || '/' : `/${bare.replace(/\/+$/, '')}`;
}

export function isTabPath(path: string): boolean {
  return TAB_PATHS.has(normalizePath(path));
}

export function hrefPath(href: Href): { path: string; params: RouteParams } {
  if (typeof href === 'string') {
    const [path, query] = href.split('?');
    const params: RouteParams = {};
    if (query) {
      for (const part of query.split('&')) {
        const [key, value] = part.split('=');
        if (key) params[decodeURIComponent(key)] = value ? decodeURIComponent(value) : '';
      }
    }
    return { path: normalizePath(path ?? '/'), params };
  }
  return { path: normalizePath(href.pathname), params: { ...(href.params ?? {}) } };
}

export type RouterSnapshot = {
  stack: AppRoute[];
};

export function currentRoute(snapshot: RouterSnapshot): AppRoute {
  return snapshot.stack[snapshot.stack.length - 1] ?? { path: '/', params: {} };
}

export function pushRoute(snapshot: RouterSnapshot, href: Href): RouterSnapshot {
  const next = hrefPath(href);
  return { stack: [...snapshot.stack, next] };
}

export function navigateRoute(snapshot: RouterSnapshot, href: Href): RouterSnapshot {
  const next = hrefPath(href);
  if (isTabPath(next.path)) {
    return { stack: [next] };
  }
  const stack = snapshot.stack.slice();
  const top = stack[stack.length - 1];
  if (top && top.path === next.path) {
    stack[stack.length - 1] = next;
    return { stack };
  }
  return { stack: [...stack, next] };
}

export function backRoute(snapshot: RouterSnapshot): RouterSnapshot {
  if (snapshot.stack.length <= 1) return { stack: [{ path: '/', params: {} }] };
  return { stack: snapshot.stack.slice(0, -1) };
}

export function setRouteParams(snapshot: RouterSnapshot, params: RouteParams): RouterSnapshot {
  const stack = snapshot.stack.slice();
  const top = currentRoute(snapshot);
  const merged: RouteParams = { ...top.params };
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }
  stack[stack.length - 1] = { path: top.path, params: merged };
  return { stack };
}

export function canGoBack(snapshot: RouterSnapshot): boolean {
  return snapshot.stack.length > 1;
}

export const INITIAL_ROUTER: RouterSnapshot = { stack: [{ path: '/', params: {} }] };
