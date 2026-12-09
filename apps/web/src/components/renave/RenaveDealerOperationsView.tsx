import React from 'react';
import { GarageStockCrud } from './GarageStockCrud';
import { GaragePeopleCrud } from './GaragePeopleCrud';
import {
  GarageEntryView,
  GarageRenaveBookView,
  GarageSaleView,
} from './GarageOperationsViews';

export type DealerTab = 'stock' | 'entry' | 'sale' | 'people' | 'queue' | 'book';

interface RenaveDealerOperationsViewProps {
  authToken: string;
  initialTab?: DealerTab;
  onNavigate?: (
    target: 'dealer-stock' | 'dealer-entry' | 'dealer-sale' | 'dealer-people' | 'dealer-renave-book',
  ) => void;
}

export function RenaveDealerOperationsView({
  authToken,
  initialTab = 'stock',
  onNavigate,
}: RenaveDealerOperationsViewProps) {
  if (initialTab === 'people') {
    return <GaragePeopleCrud authToken={authToken} />;
  }
  if (initialTab === 'entry') {
    return <GarageEntryView authToken={authToken} onNavigate={onNavigate} />;
  }
  if (initialTab === 'sale') {
    return <GarageSaleView authToken={authToken} onNavigate={onNavigate} />;
  }
  if (initialTab === 'queue' || initialTab === 'book') {
    return <GarageRenaveBookView authToken={authToken} />;
  }
  return <GarageStockCrud authToken={authToken} onNavigate={onNavigate} />;
}
