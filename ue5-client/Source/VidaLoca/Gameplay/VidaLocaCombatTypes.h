#pragma once

#include "CoreMinimal.h"
#include "VidaLocaCombatTypes.generated.h"

UENUM(BlueprintType)
enum class EVidaLocaWeaponCategory : uint8
{
	Unarmed UMETA(DisplayName = "Cuerpo a Cuerpo"),
	Pistol UMETA(DisplayName = "Pistola"),
	Magnum UMETA(DisplayName = "Magnum"),
	Rifle UMETA(DisplayName = "Rifle de Asalto"),
	Shotgun UMETA(DisplayName = "Escopeta"),
	Legendary UMETA(DisplayName = "Legendaria"),
};

USTRUCT(BlueprintType)
struct VIDALOCA_API FVidaLocaWeaponSpec
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString WeaponId = TEXT("glock19");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString DisplayName = TEXT("Glock 19 Tactica");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	EVidaLocaWeaponCategory Category = EVidaLocaWeaponCategory::Pistol;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	FString BackendKeyword = TEXT("Glock");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float BaseDamage = 24.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float ArmorPenetration = 0.25f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float FireCooldownSec = 0.22f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float VerticalRecoilDeg = 0.65f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float HorizontalRecoilDeg = 0.22f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float BaseSpreadDeg = 0.45f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float MaxBloomDeg = 3.8f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float BloomPerShotDeg = 0.48f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float Stability = 82.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float Handling = 90.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	float ReloadDurationSec = 1.1f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 MagSize = 15;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 MaxReserveAmmo = 90;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	int32 PelletCount = 1;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	bool bUnlocked = true;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Combat")
	bool bIsLegendary = false;

	FString GetCategoryTypeCode() const
	{
		switch (Category)
		{
		case EVidaLocaWeaponCategory::Unarmed: return TEXT("MELEE");
		case EVidaLocaWeaponCategory::Magnum: return TEXT("MAGNUM");
		case EVidaLocaWeaponCategory::Rifle: return TEXT("RIFLE");
		case EVidaLocaWeaponCategory::Shotgun: return TEXT("SHOTGUN");
		case EVidaLocaWeaponCategory::Legendary: return TEXT("LEGENDARY");
		default: return TEXT("PISTOL");
		}
	}

	static TArray<FVidaLocaWeaponSpec> BuildDefaultArsenal()
	{
		TArray<FVidaLocaWeaponSpec> List;

		FVidaLocaWeaponSpec Unarmed;
		Unarmed.WeaponId = TEXT("unarmed");
		Unarmed.DisplayName = TEXT("Combate Cuerpo a Cuerpo");
		Unarmed.Category = EVidaLocaWeaponCategory::Unarmed;
		Unarmed.BackendKeyword = TEXT("");
		Unarmed.BaseDamage = 22.0f;
		Unarmed.ArmorPenetration = 0.05f;
		Unarmed.FireCooldownSec = 0.42f;
		Unarmed.VerticalRecoilDeg = 0.0f;
		Unarmed.HorizontalRecoilDeg = 0.0f;
		Unarmed.BaseSpreadDeg = 0.0f;
		Unarmed.MaxBloomDeg = 0.0f;
		Unarmed.BloomPerShotDeg = 0.0f;
		Unarmed.Stability = 95.0f;
		Unarmed.Handling = 98.0f;
		Unarmed.ReloadDurationSec = 0.0f;
		Unarmed.MagSize = 0;
		Unarmed.MaxReserveAmmo = 0;
		Unarmed.PelletCount = 1;
		Unarmed.bUnlocked = true;
		List.Add(Unarmed);

		FVidaLocaWeaponSpec Glock;
		Glock.WeaponId = TEXT("glock19");
		Glock.DisplayName = TEXT("Glock 19 Tactica");
		Glock.Category = EVidaLocaWeaponCategory::Pistol;
		Glock.BackendKeyword = TEXT("Glock");
		Glock.BaseDamage = 24.0f;
		Glock.ArmorPenetration = 0.25f;
		Glock.FireCooldownSec = 0.20f;
		Glock.VerticalRecoilDeg = 0.55f;
		Glock.HorizontalRecoilDeg = 0.18f;
		Glock.BaseSpreadDeg = 0.40f;
		Glock.MaxBloomDeg = 3.2f;
		Glock.BloomPerShotDeg = 0.42f;
		Glock.Stability = 82.0f;
		Glock.Handling = 90.0f;
		Glock.ReloadDurationSec = 1.05f;
		Glock.MagSize = 15;
		Glock.MaxReserveAmmo = 90;
		Glock.PelletCount = 1;
		Glock.bUnlocked = true;
		List.Add(Glock);

		FVidaLocaWeaponSpec Deagle;
		Deagle.WeaponId = TEXT("deagle50");
		Deagle.DisplayName = TEXT("Desert Eagle .50 Oro");
		Deagle.Category = EVidaLocaWeaponCategory::Magnum;
		Deagle.BackendKeyword = TEXT("Desert");
		Deagle.BaseDamage = 54.0f;
		Deagle.ArmorPenetration = 0.65f;
		Deagle.FireCooldownSec = 0.44f;
		Deagle.VerticalRecoilDeg = 1.85f;
		Deagle.HorizontalRecoilDeg = 0.52f;
		Deagle.BaseSpreadDeg = 0.55f;
		Deagle.MaxBloomDeg = 5.0f;
		Deagle.BloomPerShotDeg = 1.15f;
		Deagle.Stability = 52.0f;
		Deagle.Handling = 68.0f;
		Deagle.ReloadDurationSec = 1.45f;
		Deagle.MagSize = 7;
		Deagle.MaxReserveAmmo = 42;
		Deagle.PelletCount = 1;
		Deagle.bUnlocked = true;
		List.Add(Deagle);

		FVidaLocaWeaponSpec Ar4;
		Ar4.WeaponId = TEXT("ar4");
		Ar4.DisplayName = TEXT("AR-4 Carabina Tactica");
		Ar4.Category = EVidaLocaWeaponCategory::Rifle;
		Ar4.BackendKeyword = TEXT("AR");
		Ar4.BaseDamage = 31.0f;
		Ar4.ArmorPenetration = 0.55f;
		Ar4.FireCooldownSec = 0.11f;
		Ar4.VerticalRecoilDeg = 0.62f;
		Ar4.HorizontalRecoilDeg = 0.34f;
		Ar4.BaseSpreadDeg = 0.50f;
		Ar4.MaxBloomDeg = 4.6f;
		Ar4.BloomPerShotDeg = 0.38f;
		Ar4.Stability = 76.0f;
		Ar4.Handling = 78.0f;
		Ar4.ReloadDurationSec = 1.65f;
		Ar4.MagSize = 30;
		Ar4.MaxReserveAmmo = 180;
		Ar4.PelletCount = 1;
		Ar4.bUnlocked = true;
		List.Add(Ar4);

		FVidaLocaWeaponSpec Shotgun;
		Shotgun.WeaponId = TEXT("breacher12g");
		Shotgun.DisplayName = TEXT("Escopeta Breacher 12G");
		Shotgun.Category = EVidaLocaWeaponCategory::Shotgun;
		Shotgun.BackendKeyword = TEXT("Escopeta");
		Shotgun.BaseDamage = 16.0f;
		Shotgun.ArmorPenetration = 0.40f;
		Shotgun.FireCooldownSec = 0.68f;
		Shotgun.VerticalRecoilDeg = 2.40f;
		Shotgun.HorizontalRecoilDeg = 0.65f;
		Shotgun.BaseSpreadDeg = 3.20f;
		Shotgun.MaxBloomDeg = 7.0f;
		Shotgun.BloomPerShotDeg = 1.4f;
		Shotgun.Stability = 58.0f;
		Shotgun.Handling = 64.0f;
		Shotgun.ReloadDurationSec = 1.95f;
		Shotgun.MagSize = 6;
		Shotgun.MaxReserveAmmo = 36;
		Shotgun.PelletCount = 6;
		Shotgun.bUnlocked = true;
		List.Add(Shotgun);

		FVidaLocaWeaponSpec Legendary;
		Legendary.WeaponId = TEXT("el_cid_500");
		Legendary.DisplayName = TEXT("El Cid .500 Legendaria");
		Legendary.Category = EVidaLocaWeaponCategory::Legendary;
		Legendary.BackendKeyword = TEXT("Cid");
		Legendary.BaseDamage = 78.0f;
		Legendary.ArmorPenetration = 0.88f;
		Legendary.FireCooldownSec = 0.36f;
		Legendary.VerticalRecoilDeg = 1.15f;
		Legendary.HorizontalRecoilDeg = 0.25f;
		Legendary.BaseSpreadDeg = 0.18f;
		Legendary.MaxBloomDeg = 2.2f;
		Legendary.BloomPerShotDeg = 0.35f;
		Legendary.Stability = 88.0f;
		Legendary.Handling = 92.0f;
		Legendary.ReloadDurationSec = 1.2f;
		Legendary.MagSize = 6;
		Legendary.MaxReserveAmmo = 48;
		Legendary.PelletCount = 1;
		Legendary.bUnlocked = false;
		Legendary.bIsLegendary = true;
		List.Add(Legendary);

		return List;
	}
};
