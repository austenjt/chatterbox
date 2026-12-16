// Assigns the deny policy from policy.bicep to the resource group. Deployed by policy.bicep.
param policyDefinitionId string
param allowedWorkspaceName string

resource assign 'Microsoft.Authorization/policyAssignments@2024-04-01' = {
  name: 'cb-deny-extra-log-analytics'
  properties: {
    displayName: 'ChatterBox: deny new Log Analytics workspaces'
    policyDefinitionId: policyDefinitionId
    parameters: { allowedWorkspaceName: { value: allowedWorkspaceName } }
    nonComplianceMessages: [
      { message: 'Log Analytics workspaces are not allowed in chatterbox-rg (cost guardrail). Use cb-dev-logs. See infra/policy.bicep.' }
    ]
  }
}
