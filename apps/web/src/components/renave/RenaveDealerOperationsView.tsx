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
  /** Veículo escolhido em outra tela para "Registrar venda"; a venda abre já com ele. */
  saleVehicleId?: string | null;
  /** Guarda o veículo escolhido (lista de estoque) antes de navegar para a venda. */
  onPickSaleVehicle?: (vehicleId: string) => void;
  onSaleVehicleConsumed?: () => void;
}

export function RenaveDealerOperationsView({
  authToken,
  initialTab = 'stock',
  onNavigate,
  saleVehicleId,
  onPickSaleVehicle,
  onSaleVehicleConsumed,
}: RenaveDealerOperationsViewProps) {
  if (initialTab === 'people') {
    return <GaragePeopleCrud authToken={authToken} />;
  }
  if (initialTab === 'entry') {
    return <GarageEntryView authToken={authToken} onNavigate={onNavigate} />;
  }
  if (initialTab === 'sale') {
    return (
      <GarageSaleView
        authToken={authToken}
        onNavigate={onNavigate}
        presetVehicleId={saleVehicleId}
        onPresetConsumed={onSaleVehicleConsumed}
      />
    );
  }
  if (initialTab === 'queue' || initialTab === 'book') {
    return <GarageRenaveBookView authToken={authToken} />;
  }
  return (
    <GarageStockCrud
      authToken={authToken}
      onNavigate={onNavigate}
      onSellVehicle={
        onPickSaleVehicle
          ? (vehicleId) => {
              onPickSaleVehicle(vehicleId);
              onNavigate?.('dealer-sale');
            }
          : undefined
      }
    />
  );
}
