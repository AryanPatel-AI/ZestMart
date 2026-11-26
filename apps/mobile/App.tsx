import React from 'react';
import { SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { formatPaise } from '@zestmart/shared';

export default function App() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.brand}>ZestMart Mobile</Text>
        <Text style={styles.subtitle}>
          Quick-commerce customer app (Android & iOS)
        </Text>
        <Text style={styles.badge}>
          Free delivery above {formatPaise(29900)}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    padding: 24,
    backgroundColor: '#f9fafb',
  },
  brand: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0c831f',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 14,
    color: '#4b5563',
  },
  badge: {
    marginTop: 16,
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
});
