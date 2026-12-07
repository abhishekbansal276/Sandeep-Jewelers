'use client';

import React from 'react';
import { MainLayout } from '@/components/layout/MainLayout';

export default function AppLoading() {
  return (
    <MainLayout pageLoading loadingLabel="page">
      <div />
    </MainLayout>
  );
}
