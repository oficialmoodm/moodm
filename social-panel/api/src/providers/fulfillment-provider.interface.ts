/**
 * Contrato desacoplado para cualquier motor de procesamiento de pedidos.
 *
 * Mantener esta interfaz separada permite desarrollar y probar todo el comercio
 * electrónico con el MockFulfillmentProvider y conectar posteriormente servicios
 * de promoción autorizados sin reconstruir pedidos, pagos ni panel admin.
 */
export interface FulfillmentDispatchRequest {
  orderId: string;
  serviceCode: string;
  targetUsername: string;
  requestedQuantity: number;
}

export interface FulfillmentProgressResult {
  providerOrderId: string;
  deliveredUnits: number;
  completed: boolean;
  message?: string;
}

export interface FulfillmentProvider {
  readonly key: string;
  readonly isSimulated: boolean;
  dispatch(request: FulfillmentDispatchRequest): Promise<FulfillmentProgressResult>;
  checkStatus(providerOrderId: string): Promise<FulfillmentProgressResult>;
  cancel(providerOrderId: string): Promise<void>;
}
