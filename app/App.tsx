import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider } from './src/api/store';
import { Navigation } from './src/nav';
import { ConfirmProvider } from './src/ui';

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <ConfirmProvider>
          <StatusBar style="auto" />
          <Navigation />
        </ConfirmProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
