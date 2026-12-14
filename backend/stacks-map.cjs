'use strict';

module.exports = (resource, logicalId) => {
  if (logicalId === 'ApiGatewayAuthorizer') {
    return { destination: 'ApiAuthorizer', force: true };
  }
  if (
    logicalId === 'ApiGatewayLogGroup'
    || logicalId === 'CustomApiGatewayAccountCloudWatchRole'
    || logicalId === 'CognitoLambdaPermission'
    || logicalId === 'CognitoLoginLambdaPermission'
    || logicalId === 'HealthLambdaPermissionApiGateway'
    || logicalId === 'PublicoProjetosListarLambdaPermissionApiGateway'
    || logicalId === 'PublicoProjetoDetalheLambdaPermissionApiGateway'
  ) {
    return { destination: 'ApiGatewayLogs', force: true };
  }
  return undefined;
};
