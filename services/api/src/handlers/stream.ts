import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { ShelterRequest } from '@blanketrun/shared';

export interface DynamoStreamRecord {
  eventName?: 'INSERT' | 'MODIFY' | 'REMOVE';
  dynamodb?: {
    NewImage?: Record<string, unknown>;
    OldImage?: Record<string, unknown>;
  };
}

export interface MidRouteStreamAlert {
  requestId: string;
  shelterName: string;
  previousNeedQty: number;
  newNeedQty: number;
  allocatedQty: number;
  surplusQty: number;
  cancelled: boolean;
}

/**
 * Inspects DynamoDB Stream events for mid-route ShelterRequest reductions
 * or cancellations so downstream notifications/logs react immediately.
 */
export function processShelterStreamRecords(records: DynamoStreamRecord[]): MidRouteStreamAlert[] {
  const alerts: MidRouteStreamAlert[] = [];

  for (const record of records) {
    if (record.eventName !== 'MODIFY' || !record.dynamodb?.NewImage) continue;

    const nextItem = unmarshall(record.dynamodb.NewImage as Parameters<typeof unmarshall>[0]);
    if (nextItem.entityType !== 'SHELTER_REQUEST' || !nextItem.data) continue;

    const prevItem = record.dynamodb.OldImage
      ? unmarshall(record.dynamodb.OldImage as Parameters<typeof unmarshall>[0])
      : undefined;

    const nextReq = nextItem.data as ShelterRequest;
    const prevReq = prevItem?.data as ShelterRequest | undefined;
    const surplusQty = Math.max(0, nextReq.allocatedQty - nextReq.needQty);

    if (surplusQty > 0 && (nextReq.needStatus === 'CANCELLED' || !prevReq || nextReq.needQty < prevReq.needQty)) {
      alerts.push({
        requestId: nextReq.requestId,
        shelterName: nextReq.shelterName,
        previousNeedQty: prevReq?.needQty ?? nextReq.needQty,
        newNeedQty: nextReq.needQty,
        allocatedQty: nextReq.allocatedQty,
        surplusQty,
        cancelled: nextReq.needStatus === 'CANCELLED',
      });
    }
  }

  return alerts;
}

export async function handler(event: { Records?: DynamoStreamRecord[] }) {
  const alerts = processShelterStreamRecords(event.Records ?? []);
  for (const alert of alerts) {
    console.info('[BlanketRun Stream] Mid-route surplus detected', JSON.stringify(alert));
  }
  return { processed: event.Records?.length ?? 0, alerts };
}
