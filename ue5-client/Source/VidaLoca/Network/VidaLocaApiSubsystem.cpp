#include "VidaLocaApiSubsystem.h"
#include "VidaLoca.h"
#include "Engine/GameInstance.h"
#include "HttpModule.h"
#include "Interfaces/IHttpResponse.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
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
	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/client/manifest"), TEXT("GET"), nullptr,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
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

			const TSharedPtr<FJsonObject>* SliceObj = nullptr;
			if (Data->TryGetObjectField(TEXT("verticalSlice"), SliceObj) && SliceObj && (*SliceObj).IsValid())
			{
				(*SliceObj)->TryGetStringField(TEXT("mapPath"), Manifest.MapPath);
				(*SliceObj)->TryGetNumberField(TEXT("footprintMeters"), Manifest.FootprintMeters);

				const TArray<TSharedPtr<FJsonValue>>* PoisArray = nullptr;
				if ((*SliceObj)->TryGetArrayField(TEXT("pois"), PoisArray) && PoisArray)
				{
					for (const TSharedPtr<FJsonValue>& Val : *PoisArray)
					{
						const TSharedPtr<FJsonObject>* PoiObj = nullptr;
						if (!Val.IsValid() || !Val->TryGetObject(PoiObj) || !PoiObj)
						{
							continue;
						}
						FVidaLocaDistrictPoi Poi;
						(*PoiObj)->TryGetStringField(TEXT("id"), Poi.PoiId);
						(*PoiObj)->TryGetStringField(TEXT("label"), Poi.Label);
						(*PoiObj)->TryGetStringField(TEXT("actionId"), Poi.ActionId);
						double Xm = 0.0, Ym = 0.0, Zm = 0.0, RadiusM = 5.0;
						TryGetFlexibleDouble(*PoiObj, TEXT("x"), Xm);
						TryGetFlexibleDouble(*PoiObj, TEXT("y"), Ym);
						TryGetFlexibleDouble(*PoiObj, TEXT("z"), Zm);
						TryGetFlexibleDouble(*PoiObj, TEXT("radius"), RadiusM);
						Poi.WorldLocationCm = FVector(Xm * 100.0, Zm * 100.0, Ym * 100.0);
						Poi.RadiusCm = static_cast<float>(RadiusM * 100.0);
						Manifest.VerticalSlicePois.Add(MoveTemp(Poi));
					}
				}
			}

			Self->CachedManifest = Manifest;
			if (!Manifest.ApiBaseUrl.IsEmpty())
			{
				FString NormalizedApiUrl = Manifest.ApiBaseUrl.TrimStartAndEnd();
				while (NormalizedApiUrl.EndsWith(TEXT("/")))
				{
					NormalizedApiUrl.LeftChopInline(1);
				}
				if (!NormalizedApiUrl.IsEmpty())
				{
					Self->ApiBaseUrl = NormalizedApiUrl;
				}
			}
			if (!Manifest.WsNativeUrl.IsEmpty())
			{
				if (UGameInstance* GI = Self->GetGameInstance())
				{
					if (UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>())
					{
						Rt->WsNativeUrl = Manifest.WsNativeUrl.TrimStartAndEnd();
					}
				}
			}
			const TSharedPtr<FJsonObject>* AndroidObj = nullptr;
			if (Data->TryGetObjectField(TEXT("android"), AndroidObj) && AndroidObj && (*AndroidObj).IsValid())
			{
				(*AndroidObj)->TryGetStringField(TEXT("packageName"), Self->CachedManifest.AndroidPackageName);
			}
			const TSharedPtr<FJsonObject>* DownloadsObj = nullptr;
			if (Data->TryGetObjectField(TEXT("downloads"), DownloadsObj) && DownloadsObj && (*DownloadsObj).IsValid())
			{
				(*DownloadsObj)->TryGetStringField(TEXT("portalUrl"), Self->CachedManifest.PortalDownloadUrl);
			}
			const TArray<TSharedPtr<FJsonValue>>* DistrictsArray = nullptr;
			if (Data->TryGetArrayField(TEXT("flagshipDistricts"), DistrictsArray) && DistrictsArray)
			{
				for (const TSharedPtr<FJsonValue>& Val : *DistrictsArray)
				{
					const TSharedPtr<FJsonObject>* DObj = nullptr;
					if (!Val.IsValid() || !Val->TryGetObject(DObj) || !DObj)
					{
						continue;
					}
					FVidaLocaFlagshipDistrict District;
					(*DObj)->TryGetStringField(TEXT("zoneId"), District.ZoneId);
					(*DObj)->TryGetStringField(TEXT("city"), District.City);
					(*DObj)->TryGetStringField(TEXT("displayName"), District.DisplayName);
					(*DObj)->TryGetStringField(TEXT("atmospherePreset"), District.AtmospherePreset);
					(*DObj)->TryGetStringField(TEXT("mapPath"), District.MapPath);
					const TArray<TSharedPtr<FJsonValue>>* PoiIds = nullptr;
					if ((*DObj)->TryGetArrayField(TEXT("pois"), PoiIds) && PoiIds)
					{
						for (const TSharedPtr<FJsonValue>& PVal : *PoiIds)
						{
							FString PoiId;
							if (PVal.IsValid() && PVal->TryGetString(PoiId))
							{
								District.Pois.Add(PoiId);
							}
						}
					}
					Self->CachedManifest.FlagshipDistricts.Add(MoveTemp(District));
				}
			}
			Self->OnManifestLoaded.Broadcast(Self->CachedManifest);
		});
}

void UVidaLocaApiSubsystem::HandleAuthPayload(bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
{
	if (!bOk || !Data.IsValid())
	{
		OnAuthCompleted.Broadcast(false, Err);
		return;
	}
	Data->TryGetStringField(TEXT("accessToken"), AccessToken);
	Data->TryGetStringField(TEXT("refreshToken"), RefreshToken);

	const TSharedPtr<FJsonObject>* UserObj = nullptr;
	if (Data->TryGetObjectField(TEXT("user"), UserObj) && UserObj && (*UserObj).IsValid())
	{
		const TSharedPtr<FJsonObject>* PlayerObj = nullptr;
		if ((*UserObj)->TryGetObjectField(TEXT("player"), PlayerObj) && PlayerObj && (*PlayerObj).IsValid())
		{
			ParsePlayerJson(*PlayerObj, CachedProfile);
			OnProfileUpdated.Broadcast(CachedProfile);
		}
	}

	const bool bAuthenticated = !AccessToken.IsEmpty();
	OnAuthCompleted.Broadcast(bAuthenticated, bAuthenticated ? TEXT("") : TEXT("Missing accessToken"));
}

void UVidaLocaApiSubsystem::LoginWithEmail(const FString& Email, const FString& Password)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("email"), Email.TrimStartAndEnd());
	Body->SetStringField(TEXT("password"), Password);

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/auth/login"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (UVidaLocaApiSubsystem* Self = WeakThis.Get())
			{
				Self->HandleAuthPayload(bOk, Data, Err);
			}
		});
}

void UVidaLocaApiSubsystem::LoginAsGuest(const FString& DisplayName)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	if (!DisplayName.IsEmpty())
	{
		Body->SetStringField(TEXT("displayName"), DisplayName.TrimStartAndEnd());
	}

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/auth/guest"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (UVidaLocaApiSubsystem* Self = WeakThis.Get())
			{
				Self->HandleAuthPayload(bOk, Data, Err);
			}
		});
}

void UVidaLocaApiSubsystem::RegisterAdultAccount(const FString& Email, const FString& Username, const FString& DisplayName, const FString& Password)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("email"), Email.TrimStartAndEnd());
	Body->SetStringField(TEXT("username"), Username.TrimStartAndEnd());
	Body->SetStringField(TEXT("displayName"), DisplayName.TrimStartAndEnd());
	Body->SetStringField(TEXT("password"), Password);
	Body->SetBoolField(TEXT("acceptedTerms"), true);
	Body->SetBoolField(TEXT("isAdultConfirmed"), true);

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/auth/register"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			if (UVidaLocaApiSubsystem* Self = WeakThis.Get())
			{
				Self->HandleAuthPayload(bOk, Data, Err);
			}
		});
}

void UVidaLocaApiSubsystem::RefreshAccessToken()
{
	RefreshTokenInternal(nullptr);
}

void UVidaLocaApiSubsystem::RefreshTokenInternal(TFunction<void(bool)> OnRefreshed)
{
	if (RefreshToken.IsEmpty())
	{
		if (OnRefreshed)
		{
			OnRefreshed(false);
		}
		return;
	}

	if (OnRefreshed)
	{
		PendingRefreshCallbacks.Add(MoveTemp(OnRefreshed));
	}

	if (bRefreshInFlight)
	{
		return;
	}

	bRefreshInFlight = true;
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("refreshToken"), RefreshToken);

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/auth/refresh"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString&)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}

			TArray<TFunction<void(bool)>> Callbacks = MoveTemp(Self->PendingRefreshCallbacks);
			Self->PendingRefreshCallbacks.Reset();
			Self->bRefreshInFlight = false;

			bool bUpdated = false;
			if (bOk && Data.IsValid())
			{
				FString NewAccess;
				FString NewRefresh;
				if (Data->TryGetStringField(TEXT("accessToken"), NewAccess) && !NewAccess.IsEmpty())
				{
					Self->AccessToken = NewAccess;
					bUpdated = true;
				}
				if (Data->TryGetStringField(TEXT("refreshToken"), NewRefresh) && !NewRefresh.IsEmpty())
				{
					Self->RefreshToken = NewRefresh;
				}
			}

			if (bUpdated)
			{
				Self->OnTokenRefreshed.Broadcast(Self->AccessToken);
			}

			for (const TFunction<void(bool)>& Cb : Callbacks)
			{
				if (Cb)
				{
					Cb(bUpdated);
				}
			}
		},
		true);
}

void UVidaLocaApiSubsystem::RefreshPlayerProfile()
{
	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/players/me"), TEXT("GET"), nullptr,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
			if (!bOk || !Data.IsValid())
			{
				UE_LOG(LogVidaLoca, Warning, TEXT("RefreshPlayerProfile failed: %s"), *Err);
				return;
			}
			Self->ParsePlayerJson(Data, Self->CachedProfile);
			Self->OnProfileUpdated.Broadcast(Self->CachedProfile);
		});
}

void UVidaLocaApiSubsystem::FetchStreetState()
{
	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/world/street"), TEXT("GET"), nullptr,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
			if (!bOk || !Data.IsValid())
			{
				UE_LOG(LogVidaLoca, Warning, TEXT("FetchStreetState failed: %s"), *Err);
				return;
			}

			FVidaLocaStreetState State;
			TSharedPtr<FJsonObject> ZoneSource = Data;
			const TSharedPtr<FJsonObject>* ZonePtr = nullptr;
			if (Data->TryGetObjectField(TEXT("zone"), ZonePtr) && ZonePtr && (*ZonePtr).IsValid())
			{
				ZoneSource = *ZonePtr;
			}
			ZoneSource->TryGetStringField(TEXT("locationId"), State.LocationId);
			Data->TryGetStringField(TEXT("zoneName"), State.ZoneName);
			ZoneSource->TryGetStringField(TEXT("vibe"), State.Vibe);

			const TArray<TSharedPtr<FJsonValue>>* ActionsArray = nullptr;
			if (ZoneSource->TryGetArrayField(TEXT("actions"), ActionsArray) && ActionsArray)
			{
				for (const TSharedPtr<FJsonValue>& Val : *ActionsArray)
				{
					const TSharedPtr<FJsonObject>* ActObj = nullptr;
					if (!Val.IsValid() || !Val->TryGetObject(ActObj) || !ActObj)
					{
						continue;
					}
					FVidaLocaStreetAction Act;
					(*ActObj)->TryGetStringField(TEXT("id"), Act.ActionId);
					(*ActObj)->TryGetStringField(TEXT("label"), Act.Label);
					(*ActObj)->TryGetStringField(TEXT("description"), Act.Description);
					(*ActObj)->TryGetNumberField(TEXT("energyCost"), Act.EnergyCost);
					State.Actions.Add(MoveTemp(Act));
				}
			}

			Self->CachedStreetState = State;
			Self->OnStreetStateLoaded.Broadcast(Self->CachedStreetState);
		});
}

void UVidaLocaApiSubsystem::ExecuteStreetAction(const FString& ActionId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("actionId"), ActionId);

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/world/action"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
			FString Narrative = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("narrative"), Narrative);
				Self->RefreshPlayerProfile();
			}
			Self->OnApiActionResult.Broadcast(TEXT("/world/action"), bOk, Narrative);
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

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/world/combat"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
			FString Narrative = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("narrative"), Narrative);
				Self->RefreshPlayerProfile();
			}
			Self->OnApiActionResult.Broadcast(TEXT("/world/combat"), bOk, Narrative);
		});
}

void UVidaLocaApiSubsystem::TravelToZone(const FString& DestinationId)
{
	TSharedPtr<FJsonObject> Body = MakeShared<FJsonObject>();
	Body->SetStringField(TEXT("destinationId"), DestinationId);

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	SendRequest(TEXT("/world/travel"), TEXT("POST"), Body,
		[WeakThis](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
			FString Narrative = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("narrative"), Narrative);
				Self->RefreshPlayerProfile();
				Self->FetchStreetState();
			}
			Self->OnApiActionResult.Broadcast(TEXT("/world/travel"), bOk, Narrative);
		});
}

void UVidaLocaApiSubsystem::EquipWeapon(const FString& WeaponId)
{
	if (WeaponId.IsEmpty())
	{
		return;
	}

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	const FString Endpoint = FString::Printf(TEXT("/inventory/weapons/equip/%s"), *WeaponId);
	SendRequest(Endpoint, TEXT("POST"), MakeShared<FJsonObject>(),
		[WeakThis, Endpoint](bool bOk, const TSharedPtr<FJsonObject>& Data, const FString& Err)
		{
			UVidaLocaApiSubsystem* Self = WeakThis.Get();
			if (!Self)
			{
				return;
			}
			FString Msg = Err;
			if (bOk && Data.IsValid())
			{
				Data->TryGetStringField(TEXT("message"), Msg);
				Self->RefreshPlayerProfile();
			}
			Self->OnApiActionResult.Broadcast(Endpoint, bOk, Msg);
		});
}

bool UVidaLocaApiSubsystem::GetEquippedWeapon(FVidaLocaWeaponLoadout& OutWeapon) const
{
	for (const FVidaLocaWeaponLoadout& Weapon : CachedProfile.Weapons)
	{
		if (Weapon.bEquipped)
		{
			OutWeapon = Weapon;
			return true;
		}
	}
	if (CachedProfile.Weapons.Num() > 0)
	{
		OutWeapon = CachedProfile.Weapons[0];
		return true;
	}
	return false;
}

bool UVidaLocaApiSubsystem::GetPrimaryVehicle(FVidaLocaVehicleLoadout& OutVehicle) const
{
	for (const FVidaLocaVehicleLoadout& Vehicle : CachedProfile.Vehicles)
	{
		if (Vehicle.bIsPrimary)
		{
			OutVehicle = Vehicle;
			return true;
		}
	}
	if (CachedProfile.Vehicles.Num() > 0)
	{
		OutVehicle = CachedProfile.Vehicles[0];
		return true;
	}
	return false;
}

void UVidaLocaApiSubsystem::SendRequest(
	const FString& Endpoint,
	const FString& Verb,
	const TSharedPtr<FJsonObject>& Body,
	TFunction<void(bool, const TSharedPtr<FJsonObject>&, const FString&)> Callback,
	bool bIsRetryAfterRefresh)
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

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	Req->OnProcessRequestComplete().BindLambda(
		[WeakThis, Endpoint, Verb, Body, Callback, bIsRetryAfterRefresh](FHttpRequestPtr, FHttpResponsePtr Response, bool bSucceeded)
		{
			if (!bSucceeded || !Response.IsValid())
			{
				Callback(false, nullptr, TEXT("Network error"));
				return;
			}

			const int32 Code = Response->GetResponseCode();
			if (Code == 401 && !bIsRetryAfterRefresh && !Endpoint.StartsWith(TEXT("/auth/")))
			{
				if (UVidaLocaApiSubsystem* Self = WeakThis.Get())
				{
					if (!Self->RefreshToken.IsEmpty())
					{
						Self->RefreshTokenInternal([WeakThis, Endpoint, Verb, Body, Callback](bool bRefreshed)
						{
							if (UVidaLocaApiSubsystem* RetrySelf = WeakThis.Get())
							{
								if (bRefreshed)
								{
									RetrySelf->SendRequest(Endpoint, Verb, Body, Callback, true);
									return;
								}
							}
							Callback(false, nullptr, TEXT("Session expired (HTTP 401)"));
						});
						return;
					}
				}
			}

			const FString Raw = Response->GetContentAsString();
			TSharedPtr<FJsonValue> ParsedVal;
			TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(Raw);

			if (!FJsonSerializer::Deserialize(Reader, ParsedVal) || !ParsedVal.IsValid())
			{
				Callback(false, nullptr, FString::Printf(TEXT("Invalid JSON (HTTP %d)"), Code));
				return;
			}

			if (ParsedVal->Type == EJson::Array)
			{
				TSharedPtr<FJsonObject> ArrayWrapper = MakeShared<FJsonObject>();
				ArrayWrapper->SetArrayField(TEXT("items"), ParsedVal->AsArray());
				const bool bOk = (Code >= 200 && Code < 300);
				Callback(bOk, ArrayWrapper, bOk ? TEXT("") : Raw);
				return;
			}

			const TSharedPtr<FJsonObject> Root = ParsedVal->AsObject();
			if (!Root.IsValid())
			{
				Callback(false, nullptr, FString::Printf(TEXT("Invalid JSON object (HTTP %d)"), Code));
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
				if (Root->TryGetObjectField(TEXT("data"), DataObj) && DataObj && (*DataObj).IsValid())
				{
					Callback(true, *DataObj, TEXT(""));
					return;
				}
				const TArray<TSharedPtr<FJsonValue>>* DataArray = nullptr;
				if (Root->TryGetArrayField(TEXT("data"), DataArray) && DataArray)
				{
					TSharedPtr<FJsonObject> ArrayWrapper = MakeShared<FJsonObject>();
					ArrayWrapper->SetArrayField(TEXT("items"), *DataArray);
					Callback(true, ArrayWrapper, TEXT(""));
					return;
				}
			}

			Callback(Code >= 200 && Code < 300, Root, Code >= 200 && Code < 300 ? TEXT("") : Raw);
		});

	Req->ProcessRequest();
}

void UVidaLocaApiSubsystem::SendAuthenticatedJsonRequest(
	const FString& Endpoint,
	const FString& Verb,
	const FString& JsonBody,
	TFunction<void(bool, const FString&, const FString&)> Callback,
	bool bRefreshProfileOnSuccess,
	bool bIsRetryAfterRefresh)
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

	if (!JsonBody.IsEmpty() && Verb != TEXT("GET"))
	{
		Req->SetContentAsString(JsonBody);
	}

	TWeakObjectPtr<UVidaLocaApiSubsystem> WeakThis(this);
	Req->OnProcessRequestComplete().BindLambda(
		[WeakThis, Endpoint, Verb, JsonBody, Callback, bRefreshProfileOnSuccess, bIsRetryAfterRefresh](
			FHttpRequestPtr,
			FHttpResponsePtr Response,
			bool bSucceeded)
		{
			if (!bSucceeded || !Response.IsValid())
			{
				Callback(false, TEXT(""), TEXT("Network error"));
				return;
			}

			const int32 Code = Response->GetResponseCode();
			if (Code == 401 && !bIsRetryAfterRefresh && !Endpoint.StartsWith(TEXT("/auth/")))
			{
				if (UVidaLocaApiSubsystem* Self = WeakThis.Get())
				{
					if (!Self->RefreshToken.IsEmpty())
					{
						Self->RefreshTokenInternal([WeakThis, Endpoint, Verb, JsonBody, Callback, bRefreshProfileOnSuccess](bool bRefreshed)
						{
							if (UVidaLocaApiSubsystem* RetrySelf = WeakThis.Get())
							{
								if (bRefreshed)
								{
									RetrySelf->SendAuthenticatedJsonRequest(
										Endpoint,
										Verb,
										JsonBody,
										Callback,
										bRefreshProfileOnSuccess,
										true);
									return;
								}
							}
							Callback(false, TEXT(""), TEXT("Session expired (HTTP 401)"));
						});
						return;
					}
				}
			}

			const FString Raw = Response->GetContentAsString();
			const bool bOk = (Code >= 200 && Code < 300);
			if (bOk && bRefreshProfileOnSuccess)
			{
				if (UVidaLocaApiSubsystem* Self = WeakThis.Get())
				{
					Self->RefreshPlayerProfile();
				}
			}
			Callback(bOk, Raw, bOk ? TEXT("") : Raw);
		});

	Req->ProcessRequest();
}

bool UVidaLocaApiSubsystem::TryGetFlexibleDouble(const TSharedPtr<FJsonObject>& Obj, const FString& FieldName, double& OutValue)
{
	if (!Obj.IsValid())
	{
		return false;
	}
	if (Obj->TryGetNumberField(FieldName, OutValue))
	{
		return true;
	}
	FString StrVal;
	if (Obj->TryGetStringField(FieldName, StrVal))
	{
		OutValue = FCString::Atod(*StrVal);
		return true;
	}
	return false;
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
	TryGetFlexibleDouble(PlayerObj, TEXT("euros"), OutProfile.Euros);
	PlayerObj->TryGetNumberField(TEXT("vidaCoins"), OutProfile.VidaCoins);
	PlayerObj->TryGetNumberField(TEXT("health"), OutProfile.Health);
	PlayerObj->TryGetNumberField(TEXT("energy"), OutProfile.Energy);
	PlayerObj->TryGetNumberField(TEXT("reputation"), OutProfile.Reputation);
	PlayerObj->TryGetNumberField(TEXT("heat"), OutProfile.Heat);
	PlayerObj->TryGetNumberField(TEXT("wantedLevel"), OutProfile.WantedLevel);
	PlayerObj->TryGetStringField(TEXT("locationId"), OutProfile.LocationId);
	PlayerObj->TryGetBoolField(TEXT("isVip"), OutProfile.bIsVip);

	const TArray<TSharedPtr<FJsonValue>>* WeaponsArray = nullptr;
	if (PlayerObj->TryGetArrayField(TEXT("weapons"), WeaponsArray) && WeaponsArray)
	{
		OutProfile.Weapons.Reset();
		for (const TSharedPtr<FJsonValue>& Val : *WeaponsArray)
		{
			const TSharedPtr<FJsonObject>* WObj = nullptr;
			if (!Val.IsValid() || !Val->TryGetObject(WObj) || !WObj)
			{
				continue;
			}
			FVidaLocaWeaponLoadout Weapon;
			(*WObj)->TryGetStringField(TEXT("id"), Weapon.WeaponId);
			(*WObj)->TryGetStringField(TEXT("name"), Weapon.Name);
			(*WObj)->TryGetStringField(TEXT("category"), Weapon.Category);
			(*WObj)->TryGetNumberField(TEXT("damage"), Weapon.Damage);
			(*WObj)->TryGetNumberField(TEXT("accuracy"), Weapon.Accuracy);
			(*WObj)->TryGetNumberField(TEXT("fireRate"), Weapon.FireRate);
			(*WObj)->TryGetNumberField(TEXT("ammo"), Weapon.Ammo);
			(*WObj)->TryGetBoolField(TEXT("equipped"), Weapon.bEquipped);
			OutProfile.Weapons.Add(MoveTemp(Weapon));
		}
	}

	const TArray<TSharedPtr<FJsonValue>>* VehiclesArray = nullptr;
	if (PlayerObj->TryGetArrayField(TEXT("vehicles"), VehiclesArray) && VehiclesArray)
	{
		OutProfile.Vehicles.Reset();
		for (const TSharedPtr<FJsonValue>& Val : *VehiclesArray)
		{
			const TSharedPtr<FJsonObject>* VObj = nullptr;
			if (!Val.IsValid() || !Val->TryGetObject(VObj) || !VObj)
			{
				continue;
			}
			FVidaLocaVehicleLoadout Veh;
			(*VObj)->TryGetStringField(TEXT("id"), Veh.VehicleId);
			(*VObj)->TryGetNumberField(TEXT("condition"), Veh.Condition);
			(*VObj)->TryGetBoolField(TEXT("isPrimary"), Veh.bIsPrimary);

			const TSharedPtr<FJsonObject>* TemplateObj = nullptr;
			if ((*VObj)->TryGetObjectField(TEXT("template"), TemplateObj) && TemplateObj && (*TemplateObj).IsValid())
			{
				(*TemplateObj)->TryGetStringField(TEXT("name"), Veh.Name);
				(*TemplateObj)->TryGetStringField(TEXT("vehicleClass"), Veh.VehicleClass);
			}
			OutProfile.Vehicles.Add(MoveTemp(Veh));
		}
	}
}

FString UVidaLocaApiSubsystem::ResolveMapPathForZone(const FString& ZoneId) const
{
	for (const FVidaLocaFlagshipDistrict& District : CachedManifest.FlagshipDistricts)
	{
		if (District.ZoneId == ZoneId && !District.MapPath.IsEmpty())
		{
			return District.MapPath;
		}
	}

	if (ZoneId == TEXT("puerto_banus") || ZoneId == TEXT("marbella_centro"))
	{
		return TEXT("/Game/Maps/L_Marbella_PuertoBanus");
	}
	if (ZoneId == TEXT("barcelona_gotico") || ZoneId == TEXT("barcelona_ramblas"))
	{
		return TEXT("/Game/Maps/L_Barcelona_GoticoRamblas");
	}
	if (ZoneId == TEXT("ibiza_daltvila") || ZoneId == TEXT("valencia_artes") || ZoneId == TEXT("palma_paseo"))
	{
		return TEXT("/Game/Maps/L_Ibiza_MarinaBotafoch");
	}
	return TEXT("/Game/Maps/L_MadridCentro_GranVia");
}

bool UVidaLocaApiSubsystem::IsClientUpdateRequired(const FString& LocalVersion) const
{
	return !CachedManifest.LatestClientVersion.IsEmpty() && CachedManifest.LatestClientVersion != LocalVersion;
}
