import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { BackHandler, Pressable, Text } from 'react-native';

import BrandScreen from '../../app/(tabs)/brand';
import HelpScreen from '../../app/(tabs)/help';
import HomeScreen from '../../app/(tabs)/index';
import RemoteScreen from '../../app/(tabs)/remote';
import TabsLayout from '../../app/(tabs)/_layout';
import CountdownScreen from '../../app/countdown';
import NotFoundScreen from '../../app/+not-found';
import SetupScreen from '../../app/setup';
import TimerScreen from '../../app/timer';
import WorkoutScreen from '../../app/workout';
import {
  INITIAL_ROUTER,
  backRoute,
  canGoBack,
  currentRoute,
  navigateRoute,
  pushRoute,
  setRouteParams,
  type Href,
  type RouteParams,
  type RouterSnapshot,
} from './routerState';

export type { Href };

type BackGuard = (info: { repeat: () => void }) => void;

let snapshot: RouterSnapshot = INITIAL_ROUTER;
const listeners = new Set<() => void>();
let backGuard: BackGuard | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): RouterSnapshot {
  return snapshot;
}

function commit(next: RouterSnapshot): void {
  snapshot = next;
  emit();
}

function pop(): void {
  commit(backRoute(snapshot));
}

export const router = {
  push(href: Href): void {
    commit(pushRoute(snapshot, href));
  },
  navigate(href: Href): void {
    commit(navigateRoute(snapshot, href));
  },
  replace(href: Href): void {
    const next = navigateRoute({ stack: snapshot.stack.slice(0, -1) }, href);
    commit(next.stack.length === 0 ? navigateRoute(INITIAL_ROUTER, href) : next);
  },
  back(): void {
    if (backGuard) {
      backGuard({ repeat: pop });
      return;
    }
    pop();
  },
  canGoBack(): boolean {
    return canGoBack(snapshot);
  },
  setParams(params: RouteParams): void {
    commit(setRouteParams(snapshot, params));
  },
};

const RouterContext = createContext<RouterSnapshot>(INITIAL_ROUTER);

export function RouterProvider({ children }: { children: ReactNode }) {
  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack(snapshot)) {
        router.back();
        return true;
      }
      if (currentRoute(snapshot).path !== '/') {
        router.navigate('/');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, []);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

function useRouterSnapshot(): RouterSnapshot {
  return useContext(RouterContext);
}

export function usePathname(): string {
  return currentRoute(useRouterSnapshot()).path;
}

export function useLocalSearchParams<T extends RouteParams = RouteParams>(): T {
  return currentRoute(useRouterSnapshot()).params as T;
}

export function useRouter(): typeof router {
  return router;
}

/**
 * Runs while this screen is mounted. The Vega router mounts only the active
 * screen, so mount matches Expo Router focus for these routes.
 */
export function useFocusEffect(effect: () => void | (() => void)): void {
  useEffect(() => {
    const cleanup = effect();
    return typeof cleanup === 'function' ? cleanup : undefined;
  }, [effect]);
}

/** Hardware Back on the timer asks the screen before the stack pops. */
export function usePreventRemove(active: boolean, onPrevent: BackGuard): void {
  useEffect(() => {
    if (!active) return undefined;
    backGuard = onPrevent;
    return () => {
      if (backGuard === onPrevent) backGuard = null;
    };
  }, [active, onPrevent]);
}

function screenFor(path: string) {
  switch (path) {
    case '/setup':
      return SetupScreen;
    case '/countdown':
      return CountdownScreen;
    case '/timer':
      return TimerScreen;
    case '/workout':
      return WorkoutScreen;
    case '/':
      return HomeScreen;
    case '/brand':
      return BrandScreen;
    case '/help':
      return HelpScreen;
    case '/remote':
      return RemoteScreen;
    default:
      return NotFoundScreen;
  }
}

export function Stack({
  children: _children,
}: {
  children?: ReactNode;
  screenOptions?: Record<string, unknown>;
}) {
  const path = usePathname();
  if (path === '/' || path === '/brand' || path === '/help' || path === '/remote') {
    return <TabsLayout />;
  }
  const Screen = screenFor(path);
  return <Screen />;
}

Stack.Screen = function StackScreen(_props: { name: string; options?: Record<string, unknown> }) {
  return null;
};

export function Slot() {
  const path = usePathname();
  const Screen = screenFor(path === '/' || path === '/brand' || path === '/help' || path === '/remote' ? path : '/');
  return <Screen />;
}

export function Tabs({ children }: { children?: ReactNode; screenOptions?: Record<string, unknown> }) {
  return <>{children}</>;
}

Tabs.Screen = function TabsScreen(_props: Record<string, unknown>) {
  return null;
};

export function Link({ href, children }: { href: Href; children?: ReactNode }) {
  const label = useMemo(() => (typeof children === 'string' ? children : 'Open'), [children]);
  const go = useCallback(() => {
    router.navigate(href);
  }, [href]);
  return (
    <Pressable onPress={go} accessibilityRole="link">
      {typeof children === 'string' || children == null ? <Text>{label}</Text> : children}
    </Pressable>
  );
}
