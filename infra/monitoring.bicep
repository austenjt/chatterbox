// Alerts and budget for production. Deployed on its own, so it never touches the app's settings.
// Only metric alerts: there is no Log Analytics workspace or Application Insights to query (see infra/policy.bicep).
targetScope = 'resourceGroup'

@description('Where alerts are emailed. Passed at deploy time; keep it out of the repository.')
param alertEmail string
param monthlyBudget int = 10
@description('First day of a month, not later than the current one')
param budgetStart string = '2026-12-01'
param signalrName string = 'cb-dev-signalr-d5proe'
param cosmosAccountName string = 'chatterboxim-cosmos'

resource signalr 'Microsoft.SignalRService/signalR@2024-03-01' existing = { name: signalrName }
resource cosmos 'Microsoft.DocumentDB/databaseAccounts@2024-11-15' existing = { name: cosmosAccountName }

resource email 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'cb-alerts'
  location: 'global'
  properties: {
    groupShortName: 'chatterbox'
    enabled: true
    emailReceivers: [{ name: 'owner', emailAddress: alertEmail, useCommonAlertSchema: true }]
  }
}

// 50,000 request units in 15 minutes is far beyond a small group's normal use, and about a cent each time.
var metricAlerts = [
  { name: 'cb-database-usage', description: 'Database usage is unusually high', scope: cosmos.id, namespace: 'Microsoft.DocumentDB/databaseAccounts', metric: 'TotalRequestUnits', aggregation: 'Total', threshold: 50000 }
  { name: 'cb-live-connections', description: 'Live connections are close to the free tier limit of 20', scope: signalr.id, namespace: 'Microsoft.SignalRService/signalR', metric: 'ConnectionCount', aggregation: 'Maximum', threshold: 16 }
]

resource alerts 'Microsoft.Insights/metricAlerts@2018-03-01' = [for a in metricAlerts: {
  name: a.name
  location: 'global'
  properties: {
    description: a.description
    severity: 3
    enabled: true
    scopes: [a.scope]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [{ name: 'high', metricNamespace: a.namespace, metricName: a.metric, operator: 'GreaterThan', threshold: a.threshold, timeAggregation: a.aggregation, criterionType: 'StaticThresholdCriterion' }]
    }
    actions: [{ actionGroupId: email.id }]
  }
}]

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'cb-monthly'
  properties: {
    category: 'Cost'
    amount: monthlyBudget
    timeGrain: 'Monthly'
    timePeriod: { startDate: budgetStart }
    notifications: {
      at80: { enabled: true, operator: 'GreaterThanOrEqualTo', threshold: 80, contactEmails: [alertEmail] }
      at100: { enabled: true, operator: 'GreaterThanOrEqualTo', threshold: 100, contactEmails: [alertEmail] }
    }
  }
}
