// The slice of play-services-auth (21.x) the Google Drive backup uses: the Authorization API
// (com.google.android.gms.auth.api.identity). Signatures as published in Google's reference docs; Java static methods
// become a companion object here so Kotlin calls them the same way.
package com.google.android.gms.auth.api.identity

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Task

class Identity private constructor() {
  companion object {
    @JvmStatic fun getAuthorizationClient(activity: Activity): AuthorizationClient = throw UnsupportedOperationException()
    @JvmStatic fun getAuthorizationClient(context: Context): AuthorizationClient = throw UnsupportedOperationException()
  }
}

interface AuthorizationClient {
  fun authorize(request: AuthorizationRequest): Task<AuthorizationResult>
  fun getAuthorizationResultFromIntent(data: Intent?): AuthorizationResult
}

class AuthorizationRequest private constructor() {
  class Builder {
    fun setRequestedScopes(scopes: List<Scope>): Builder = this
    fun build(): AuthorizationRequest = AuthorizationRequest()
  }
  companion object {
    @JvmStatic fun builder(): Builder = Builder()
  }
}

abstract class AuthorizationResult {
  abstract fun hasResolution(): Boolean
  abstract fun getPendingIntent(): PendingIntent?
  abstract fun getAccessToken(): String?
  abstract fun getGrantedScopes(): List<String>
}
