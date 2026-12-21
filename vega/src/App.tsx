import { Component, type ErrorInfo, type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RootLayout, { ErrorBoundary as RouteError } from '../../app/_layout';
import { RouterProvider } from '../shims/expo-router';

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {}

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <RouteError
        error={this.state.error}
        retry={async () => {
          this.setState({ error: null });
        }}
      />
    );
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <RouterProvider>
        <AppErrorBoundary>
          <RootLayout />
        </AppErrorBoundary>
      </RouterProvider>
    </SafeAreaProvider>
  );
}
