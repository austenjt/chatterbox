// Assigns the deny policy from policy.bicep to the resource group. Deployed by policy.bicep.
param policyDefinitionId string

resource assign 'Microsoft.Authorization/policyAssignments@2024-04-01' = {
  name: 'cb-deny-extra-log-analytics'
  properties: {
    displayName: 'ChatterBox: deny Log Analytics and Application Insights'
    policyDefinitionId: policyDefinitionId
    nonComplianceMessages: [
      { message: 'Log Analytics workspaces and Application Insights are not allowed in chatterbox-rg (cost guardrail). See infra/policy.bicep.' }
    ]
  }
}
