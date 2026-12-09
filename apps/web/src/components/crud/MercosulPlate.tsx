import React from 'react';

interface MercosulPlateProps {
  plate: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

export function MercosulPlate({ plate, size = 'sm' }: MercosulPlateProps) {
  const sizes = {
    xs: {
      wrapper: 'w-[78px] rounded-[5px]',
      band: 'h-[8px] text-[5.5px] px-1',
      text: 'text-[11px] py-[2px] tracking-[0.08em]',
    },
    sm: {
      wrapper: 'w-[88px] rounded-[5px]',
      band: 'h-[9px] text-[6px] px-1.5',
      text: 'text-xs py-0.5 tracking-[0.08em]',
    },
    md: {
      wrapper: 'w-[104px] rounded-[6px]',
      band: 'h-[11px] text-[7px] px-1.5',
      text: 'text-sm py-0.5 tracking-[0.1em]',
    },
    lg: {
      wrapper: 'w-[138px] rounded-[7px]',
      band: 'h-[14px] text-[8px] px-2',
      text: 'text-lg py-1 tracking-[0.12em]',
    },
  }[size];

  const cleanPlate = (plate || '-------').toUpperCase();

  return (
    <div
      className={`inline-flex flex-col overflow-hidden border border-[#033744]/40 dark:border-[#9CB9C1]/35 bg-[#FDFEFF] text-[#0C1114] shrink-0 select-all ${sizes.wrapper}`}
      aria-label={`Placa Mercosul ${cleanPlate}`}
    >
      <div
        className={`flex items-center justify-between bg-[#003399] text-[#FDFEFF] font-bold leading-none ${sizes.band}`}
      >
        <span className="opacity-85">BR</span>
        <span>BRASIL</span>
        <span className="w-1.5 h-1 rounded-[1px] bg-[#10B981]" aria-hidden="true" />
      </div>
      <div className={`font-data font-bold text-center leading-tight ${sizes.text}`}>
        {cleanPlate}
      </div>
    </div>
  );
}
