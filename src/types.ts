export interface ShopInfo {
  shopName: string;
  wifiName: string;
  retentionHours: number;
  isShopComputer: boolean;
}

export interface Receipt { reference: string; receivedAt: string }

export interface Job {
  id: string;
  reference: string;
  name: string;
  notes: string;
  copies: number;
  color: 'black-white' | 'color';
  paper: string;
  status: 'received' | 'completed';
  createdAt: string;
  files: { id: string; name: string; size: number }[];
}

export interface Network {
  addresses: { name: string; address: string; url: string }[];
  retentionHours: number;
  shopName: string;
  wifiName: string;
}
