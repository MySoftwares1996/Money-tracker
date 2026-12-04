// The slice of play-services-base the Google Drive backup uses.
package com.google.android.gms.common.api

class Scope(val scopeUri: String)

open class ApiException(val statusCode: Int) : Exception()
