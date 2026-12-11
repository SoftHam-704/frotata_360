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
  /** Papel do login (a tela esconde o que o papel nao pode; a trava e o servidor). */
  userRole?: string;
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
  userRole,
  initialTab = 'stock',
  onNavigate,
  saleVehicleId,
  onPickSaleVehicle,
  onSaleVehicleConsumed,
}: RenaveDealerOperationsViewProps) {
  if (initialTab === 'people') {
    return <GaragePeopleCrud authToken={authToken} userRole={userRole} />;
  }
  if (initialTab === 'entry') {
    return <GarageEntryView authToken={authToken} onNavigate={onNavigate} userRole={userRole} />;
  }
  if (initialTab === 'sale') {
    return (
      <GarageSaleView
        authToken={authToken}
        userRole={userRole}
        onNavigate={onNavigate}
        presetVehicleId={saleVehicleId}
        onPresetConsumed={onSaleVehicleConsumed}
      />
    );
  }
  if (initialTab === 'queue' || initialTab === 'book') {
    return <GarageRenaveBookView authToken={authToken} userRole={userRole} />;
  }
  return (
    <GarageStockCrud
      authToken={authToken}
      userRole={userRole}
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
