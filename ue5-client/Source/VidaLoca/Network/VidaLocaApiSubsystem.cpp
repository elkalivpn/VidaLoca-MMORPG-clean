#include "VidaLocaApiSubsystem.h"
#include "VidaLoca.h"
#include "HttpModule.h"
#include "Interfaces/IHttpResponse.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"

void UVidaLocaApiSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	ApiBaseUrl = ApiBaseUrl.TrimStartAndEnd();
	while (ApiBaseUrl.EndsWith(TEXT("/")))
	{
		ApiBaseUrl.LeftChopInline(1);
	}
}

void UVidaLocaApiSubsystem::FetchManifest()
{
	SendRequest(TEXT("/client/manifest"), TEXT("GET"), nullptr,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (!bOk || !Data.IsValid())
			{
				UE_LOG(LogVidaLoca, Warning, TEXT("FetchManifest failed: %s"), *Err);
				return;
			}
			FVidaLocaClientManifest Manifest;
			Data->TryGetStringField(TEXT("engine"), Manifest.Engine);
			Data->TryGetStringField(TEXT("latestClientVersion"), Manifest.LatestClientVersion);
			Data->TryGetStringField(TEXT("apiBaseUrl"), Manifest.ApiBaseUrl);
			Data->TryGetStringField(TEXT("wsNativeUrl"), Manifest.WsNativeUrl);
			Data->TryGetStringField(TEXT("verticalSliceZone"), Manifest.VerticalSliceZone);
			OnManifestLoaded.Broadcast(Manifest);
		});
}

void UVidaLocaApiSubsystem::LoginWithEmail(const FString& Email, const FString& Password)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("email"), Email.TrimStartAndEnd());
	Body->SetStringField(TEXT("password"), Password);

	SendRequest(TEXT("/auth/login"), TEXT("POST"), Body,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (!bOk || !Data.IsValid())
			{
				OnAuthCompleted.Broadcast(false, Err);
				return;
			}
			Data->TryGetStringField(TEXT("accessToken"), AccessToken);
			Data->TryGetStringField(TEXT("refreshToken"), RefreshToken);

			const TSharedPtr<FJsonObject>* UserObj = nullptr;
			if (Data->TryGetObjectField(TEXT("user"), UserObj) && UserObj)
			{
				const TSharedPtr<FJsonObject>* PlayerObj = nullptr;
				if ((*UserObj)->TryGetObjectField(TEXT("player"), PlayerObj) && PlayerObj)
				{
					ParsePlayerJson(*PlayerObj, CachedProfile);
					OnProfileUpdated.Broadcast(CachedProfile);
				}
			}
			OnAuthCompleted.Broadcast(!AccessToken.IsEmpty(), AccessToken.IsEmpty() ? TEXT("Missing accessToken") : TEXT(""));
		});
}

void UVidaLocaApiSubsystem::LoginAsGuest(const FString& DisplayName)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	if (!DisplayName.IsEmpty())
	{
		Body->SetStringField(TEXT("displayName"), DisplayName.TrimStartAndEnd());
	}

	SendRequest(TEXT("/auth/guest"), TEXT("POST"), Body,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (!bOk || !Data.IsValid())
			{
				OnAuthCompleted.Broadcast(false, Err);
				return;
			}
			Data->TryGetStringField(TEXT("accessToken"), AccessToken);
			Data->TryGetStringField(TEXT("refreshToken"), RefreshToken);

			const TSharedPtr<FJsonObject>* UserObj = nullptr;
			if (Data->TryGetObjectField(TEXT("user"), UserObj) && UserObj)
			{
				const TSharedPtr<FJsonObject>* PlayerObj = nullptr;
				if ((*UserObj)->TryGetObjectField(TEXT("player"), PlayerObj) && PlayerObj)
				{
					ParsePlayerJson(*PlayerObj, CachedProfile);
					OnProfileUpdated.Broadcast(CachedProfile);
				}
			}
			OnAuthCompleted.Broadcast(!AccessToken.IsEmpty(), AccessToken.IsEmpty() ? TEXT("Missing accessToken") : TEXT(""));
		});
}

void UVidaLocaApiSubsystem::RefreshPlayerProfile()
{
	SendRequest(TEXT("/players/me"), TEXT("GET"), nullptr,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (!bOk || !Data.IsValid())
			{
				UE_LOG(LogVidaLoca, Warning, TEXT("RefreshPlayerProfile failed: %s"), *Err);
				return;
			}
			ParsePlayerJson(Data, CachedProfile);
			OnProfileUpdated.Broadcast(CachedProfile);
		});
}

void UVidaLocaApiSubsystem::ExecuteStreetAction(const FString& ActionId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("actionId"), ActionId);

	SendRequest(TEXT("/world/action"), TEXT("POST"), Body,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			FString Narrative = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("narrative"), Narrative);
				RefreshPlayerProfile();
			}
			OnApiActionResult.Broadcast(TEXT("/world/action"), bOk, Narrative);
		});
}

void UVidaLocaApiSubsystem::ExecuteStreetCombat(const FString& TargetType, const FString& WeaponUsed)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("targetType"), TargetType);
	if (!WeaponUsed.IsEmpty())
	{
		Body->SetStringField(TEXT("weaponUsed"), WeaponUsed);
	}

	SendRequest(TEXT("/world/combat"), TEXT("POST"), Body,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			FString Narrative = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("narrative"), Narrative);
				RefreshPlayerProfile();
			}
			OnApiActionResult.Broadcast(TEXT("/world/combat"), bOk, Narrative);
		});
}

void UVidaLocaApiSubsystem::TravelToZone(const FString& DestinationId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("destinationId"), DestinationId);

	SendRequest(TEXT("/world/travel"), TEXT("POST"), Body,
		[this](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			FString Narrative = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("narrative"), Narrative);
				RefreshPlayerProfile();
			}
			OnApiActionResult.Broadcast(TEXT("/world/travel"), bOk, Narrative);
		});
}

void UVidaLocaApiSubsystem::SendRequest(
	const FString& Endpoint,
	const FString& Verb,
	const TSharedPtr<FJsonObject>& Body,
	TFunction<void(bool, const TSharedPtr<FJsonObject>&, const FString&)> Callback)
{
	TSharedRef<IHttpRequest, ESPMode::ThreadSafe> Req = FHttpModule::Get().CreateRequest();
	Req->SetURL(ApiBaseUrl + Endpoint);
	Req->SetVerb(Verb);
	Req->SetHeader(TEXT("Content-Type"), TEXT("application/json"));
	Req->SetHeader(TEXT("Accept"), TEXT("application/json"));

	if (!AccessToken.IsEmpty())
	{
		Req->SetHeader(TEXT("Authorization"), FString::Printf(TEXT("Bearer %s"), *AccessToken));
	}

	if (Body.IsValid() && Verb != TEXT("GET"))
	{
		FString Payload;
		TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&Payload);
		FJsonSerializer::Serialize(Body.ToSharedRef(), Writer);
		Req->SetContentAsString(Payload);
	}

	Req->OnProcessRequestComplete().BindLambda(
		[Callback](FHttpRequestPtr, FHttpResponsePtr Response, bool bSucceeded)
		{
			if (!bSucceeded || !Response.IsValid())
			{
				Callback(false, nullptr, TEXT("Network error"));
				return;
			}

			const int32 Code = Response->GetResponseCode();
			const FString Raw = Response->GetContentAsString();
			TSharedPtr<FJsonObject> Root;
			TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Raw);

			if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid())
			{
				Callback(false, nullptr, FString::Printf(TEXT("Invalid JSON (HTTP %d)"), Code));
				return;
			}

			bool bEnvelopeSuccess = false;
			if (Root->TryGetBoolField(TEXT("success"), bEnvelopeSuccess))
			{
				if (!bEnvelopeSuccess || Code < 200 || Code >= 300)
				{
					FString Msg;
					if (!Root->TryGetStringField(TEXT("message"), Msg))
					{
						Msg = FString::Printf(TEXT("HTTP %d"), Code);
					}
					Callback(false, nullptr, Msg);
					return;
				}
				const TSharedPtr<FJsonObject>* DataObj = nullptr;
				if (Root->TryGetObjectField(TEXT("data"), DataObj) && DataObj)
				{
					Callback(true, *DataObj, TEXT(""));
					return;
				}
			}

			Callback(Code >= 200 && Code < 300, Root, Code >= 200 && Code < 300 ? TEXT("") : Raw);
		});

	Req->ProcessRequest();
}

void UVidaLocaApiSubsystem::ParsePlayerJson(const TSharedPtr<FJsonObject>& PlayerObj, FVidaLocaPlayerProfile& OutProfile) const
{
	if (!PlayerObj.IsValid())
	{
		return;
	}
	PlayerObj->TryGetStringField(TEXT("id"), OutProfile.PlayerId);
	PlayerObj->TryGetStringField(TEXT("displayName"), OutProfile.DisplayName);
	PlayerObj->TryGetNumberField(TEXT("level"), OutProfile.Level);
	PlayerObj->TryGetNumberField(TEXT("xp"), OutProfile.Xp);
	PlayerObj->TryGetNumberField(TEXT("euros"), OutProfile.Euros);
	PlayerObj->TryGetNumberField(TEXT("vidaCoins"), OutProfile.VidaCoins);
	PlayerObj->TryGetNumberField(TEXT("heat"), OutProfile.Heat);
	PlayerObj->TryGetNumberField(TEXT("wantedLevel"), OutProfile.WantedLevel);
	PlayerObj->TryGetStringField(TEXT("locationId"), OutProfile.LocationId);
	PlayerObj->TryGetBoolField(TEXT("isVip"), OutProfile.bIsVip);
}
