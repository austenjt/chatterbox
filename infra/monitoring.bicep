// Alerts, budget and dashboard for production. Deployed on its own, so it never touches the app's settings.
targetScope = 'resourceGroup'

@description('Where alerts are emailed. Passed at deploy time; keep it out of the repository.')
param alertEmail string
param monthlyBudget int = 10
@description('First day of a month, not later than the current one')
param budgetStart string = '2026-12-01'
param location string = resourceGroup().location
param appInsightsName string = 'cb-dev-ai'
param signalrName string = 'cb-dev-signalr-d5proe'
param cosmosAccountName string = 'chatterboxim-cosmos'

resource appInsights 'Microsoft.Insights/components@2020-02-02' existing = { name: appInsightsName }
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

resource serverErrors 'Microsoft.Insights/scheduledQueryRules@2023-03-15-preview' = {
  name: 'cb-server-errors'
  location: location
  properties: {
    displayName: 'ChatterBox: server errors'
    severity: 2
    enabled: true
    scopes: [appInsights.id]
    evaluationFrequency: 'PT15M'
    windowSize: 'PT15M'
    criteria: {
      allOf: [{
        query: 'requests | where toint(resultCode) >= 500'
        timeAggregation: 'Count'
        operator: 'GreaterThanOrEqual'
        threshold: 5
        failingPeriods: { numberOfEvaluationPeriods: 1, minFailingPeriodsToAlert: 1 }
      }]
    }
    autoMitigate: true
    actions: { actionGroups: [email.id] }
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

var panels = [
  { title: 'Requests and server errors', source: 'insights', query: 'requests | summarize requests = count(), errors = countif(toint(resultCode) >= 500) by bin(timestamp, 1h) | render timechart' }
  { title: 'Slowest routes (95th percentile, ms)', source: 'insights', query: 'requests | summarize p95 = percentile(duration, 95), calls = count() by name | order by p95 desc' }
  { title: 'Refused by rate limits', source: 'insights', query: 'requests | where resultCode == "429" | summarize count() by name' }
]
var metricPanels = [
  { title: 'Database request units', resourceType: 'microsoft.documentdb/databaseaccounts', id: cosmos.id, namespace: 'microsoft.documentdb/databaseaccounts', metric: 'microsoft.documentdb/databaseaccounts-Requests-TotalRequestUnits', aggregation: 1 }
  { title: 'Live connections', resourceType: 'microsoft.signalrservice/signalr', id: signalr.id, namespace: 'microsoft.signalrservice/signalr', metric: 'microsoft.signalrservice/signalr-Traffic-ConnectionCount', aggregation: 3 }
]
var queryItems = map(panels, p => {
  type: 3
  content: { version: 'KqlItem/1.0', title: p.title, query: p.query, size: 0, timeContext: { durationMs: 86400000 }, queryType: 0, resourceType: 'microsoft.insights/components' }
  name: p.title
})
var metricItems = map(metricPanels, p => {
  type: 10
  content: {
    version: 'MetricsItem/2.0'
    title: p.title
    size: 0
    chartType: 2
    resourceType: p.resourceType
    resourceIds: [p.id]
    timeContext: { durationMs: 86400000 }
    metrics: [{ namespace: p.namespace, metric: p.metric, aggregation: p.aggregation }]
  }
  name: p.title
})

resource dashboard 'Microsoft.Insights/workbooks@2023-06-01' = {
  name: guid(resourceGroup().id, 'chatterbox-dashboard')
  location: location
  kind: 'shared'
  properties: {
    displayName: 'ChatterBox production'
    category: 'workbook'
    sourceId: appInsights.id
    serializedData: string({ version: 'Notebook/1.0', items: concat(queryItems, metricItems), fallbackResourceIds: [appInsights.id] })
  }
}
